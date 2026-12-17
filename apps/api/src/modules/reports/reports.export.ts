import {
	buildAttachmentContentDisposition,
	buildStatementModel,
	buildStatusBadges,
	type CostComponentTotalsCents,
	calculateExportOrderLine,
	calculateReportVariantUnitCost,
	centsToDecimalString,
	escapeCsvField,
	formatCsvTextField,
	formatPercentTwoDecimals,
	type ReportFixedExpenseDto,
	type ReportSummaryDto,
	type SalesChannel,
	StatementConsistencyError,
	type StatementModel,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import { logger } from "../../lib/logger";
import { resolveWorkspaceCatalogAccess } from "../catalog/catalog-lookup";
import { toSafeInt } from "./reports.costs";
import { acquireCsvConcurrencySlot } from "./reports.export-tickets";
import { generateReportPdfBuffer } from "./reports.pdf";

export const EXPORT_ROUTE_TIMEOUT_MS = 5 * 60 * 1000;
const CSV_BATCH_SIZE = 5_000;
const CRLF = "\r\n";
const UTF8_BOM = "\uFEFF";

const PLATFORM_LABELS: Record<SalesChannel, string> = {
	AMAZON: "Amazon",
	SHOPIFY: "Shopify",
	WALMART: "Walmart",
};

interface ExportReportRecord {
	id: string;
	name: string;
	workspaceName: string;
	salesChannel: SalesChannel;
	dateFrom: Date;
	dateTo: Date;
	status: "DRAFT" | "DONE";
	canadaProfitsCents: number;
	reimbursementsInputCents: number;
	totalSalesCents: bigint | null;
	reimbursementsCents: bigint | null;
	totalIncomeCents: bigint | null;
	operatingExpenseCents: bigint | null;
	fixedExpensesCents: bigint | null;
	totalCostCents: bigint | null;
	netProfitCents: bigint | null;
	netProfitPercentHundredths: bigint | null;
	doneAt: Date | null;
}

interface RawGroupedVariantCostRow {
	units: string;
	salesPriceCents: number;
	cogs: number;
	prepAndLabel: number;
	channelInbound: number;
	shippingCost: number;
	inboundWarehouse: number;
	otherCosts: number;
}

interface RawFixedExpenseRow {
	id: string;
	reportId: string;
	name: string;
	amountCents: number;
	createdAt: Date;
	updatedAt: Date;
}

interface RawExportOrderLineRow {
	id: string;
	orderId: string;
	orderDate: Date;
	status: string;
	productName: string;
	variantName: string | null;
	sku: string;
	quantity: number;
	priceCents: number;
	discountCents: number;
	incentiveCents: number;
	snapshotSalesPriceCents: number;
	cogs: number;
	prepAndLabel: number;
	channelInbound: number;
	shippingCost: number;
	inboundWarehouse: number;
	otherCosts: number;
}

export interface ExportTestHooks {
	afterSummary?: () => Promise<void>;
	forceExpectedLineCountMismatch?: boolean;
}

function formatDateOnly(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export async function assertReportExportable(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<{ reportId: string; workspaceId: string }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const report = await db.report.findFirst({
		where: { id: params.reportId, workspaceId: workspace.id },
		select: { id: true, status: true },
	});
	if (!report) {
		throw new AppError(404, "Report not found");
	}
	if (report.status !== "DONE") {
		throw new AppError(409, "Only saved reports can be exported", "CONFLICT");
	}

	return { reportId: report.id, workspaceId: workspace.id };
}

async function loadExportStatementTx(
	tx: Prisma.TransactionClient,
	params: { workspaceId: string; reportId: string },
): Promise<{
	report: ExportReportRecord;
	statement: StatementModel;
	distinctOrderCount: number;
	totalLineCount: number;
}> {
	const [reportRow] = await tx.$queryRaw<ExportReportRecord[]>(
		Prisma.sql`
			SELECT
				r."id",
				r."name",
				w."name" AS "workspaceName",
				r."salesChannel",
				r."dateFrom",
				r."dateTo",
				r."status",
				r."canadaProfitsCents",
				r."reimbursementsInputCents",
				r."totalSalesCents",
				r."reimbursementsCents",
				r."totalIncomeCents",
				r."operatingExpenseCents",
				r."fixedExpensesCents",
				r."totalCostCents",
				r."netProfitCents",
				r."netProfitPercentHundredths",
				r."doneAt"
			FROM "report" r
			JOIN "workspace" w ON w."id" = r."workspaceId"
			WHERE r."id" = ${params.reportId}::uuid
				AND r."workspaceId" = ${params.workspaceId}::uuid
		`,
	);

	if (!reportRow) {
		throw new AppError(404, "Report not found");
	}
	if (reportRow.status !== "DONE") {
		throw new AppError(409, "Only saved reports can be exported", "CONFLICT");
	}

	const [fixedExpenseRows, variantCostRows, countRows, statusRows] =
		await Promise.all([
			tx.$queryRaw<RawFixedExpenseRow[]>(
				Prisma.sql`
					SELECT "id", "reportId", "name", "amountCents", "createdAt", "updatedAt"
					FROM "report_fixed_expense"
					WHERE "reportId" = ${params.reportId}::uuid
						AND "workspaceId" = ${params.workspaceId}::uuid
					ORDER BY "createdAt" ASC, "id" ASC
				`,
			),
			tx.$queryRaw<RawGroupedVariantCostRow[]>(
				Prisma.sql`
					SELECT
						COALESCE(SUM(
							CASE WHEN r."statusKey" IN ('cancelled', 'canceled')
								THEN -r."quantity"::numeric
								ELSE r."quantity"::numeric
							END
						), 0)::numeric(38, 0)::text AS "units",
						rvc."salesPriceCents",
						rvc."cogs",
						rvc."prepAndLabel",
						rvc."channelInbound",
						rvc."shippingCost",
						rvc."inboundWarehouse",
						rvc."otherCosts"
					FROM "report_order_line" r
					JOIN "report_variant_cost" rvc
						ON rvc."reportId" = r."reportId"
						AND rvc."variantId" = r."variantId"
					WHERE r."reportId" = ${params.reportId}::uuid
						AND r."workspaceId" = ${params.workspaceId}::uuid
					GROUP BY r."variantId", rvc."id"
				`,
			),
			tx.$queryRaw<
				Array<{ distinctOrderCount: bigint; totalLineCount: bigint }>
			>(
				Prisma.sql`
					SELECT
						COUNT(DISTINCT "orderId")::bigint AS "distinctOrderCount",
						COUNT(*)::bigint AS "totalLineCount"
					FROM "report_order_line"
					WHERE "reportId" = ${params.reportId}::uuid
						AND "workspaceId" = ${params.workspaceId}::uuid
				`,
			),
			tx.$queryRaw<Array<{ status: string; orderCount: bigint }>>(
				Prisma.sql`
					SELECT "status", COUNT(DISTINCT "orderId")::bigint AS "orderCount"
					FROM "report_order_line"
					WHERE "reportId" = ${params.reportId}::uuid
						AND "workspaceId" = ${params.workspaceId}::uuid
					GROUP BY "status"
				`,
			),
		]);

	let sellerFeeBig = 0n;
	let cogsBig = 0n;
	let prepAndLabelBig = 0n;
	let channelInboundBig = 0n;
	let shippingCostBig = 0n;
	let inboundWarehouseBig = 0n;
	let otherCostsBig = 0n;

	for (const row of variantCostRows) {
		const signedUnits = BigInt(row.units);
		const { sellerFee } = calculateReportVariantUnitCost({
			channel: reportRow.salesChannel,
			salesPriceCents: row.salesPriceCents,
			costs: {
				cogs: row.cogs,
				prepAndLabel: row.prepAndLabel,
				channelInbound: row.channelInbound,
				shippingCost: row.shippingCost,
				inboundWarehouse: row.inboundWarehouse,
				otherCosts: row.otherCosts,
			},
		});
		sellerFeeBig += BigInt(sellerFee) * signedUnits;
		cogsBig += BigInt(row.cogs) * signedUnits;
		prepAndLabelBig += BigInt(row.prepAndLabel) * signedUnits;
		channelInboundBig += BigInt(row.channelInbound) * signedUnits;
		shippingCostBig += BigInt(row.shippingCost) * signedUnits;
		inboundWarehouseBig += BigInt(row.inboundWarehouse) * signedUnits;
		otherCostsBig += BigInt(row.otherCosts) * signedUnits;
	}

	const costComponentTotals: CostComponentTotalsCents = {
		sellerFeeCents: toSafeInt(sellerFeeBig),
		cogsCents: toSafeInt(cogsBig),
		prepAndLabelCents: toSafeInt(prepAndLabelBig),
		channelInboundCents: toSafeInt(channelInboundBig),
		shippingCostCents: toSafeInt(shippingCostBig),
		inboundWarehouseCents: toSafeInt(inboundWarehouseBig),
		otherCostsCents: toSafeInt(otherCostsBig),
	};

	const fixedExpenses: ReportFixedExpenseDto[] = fixedExpenseRows.map(
		(row) => ({
			id: row.id,
			reportId: row.reportId,
			name: row.name,
			amountCents: row.amountCents,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}),
	);

	const summaryDto: ReportSummaryDto = {
		totals: {
			totalSales: toSafeInt(reportRow.totalSalesCents),
			reimbursements: toSafeInt(reportRow.reimbursementsCents),
			totalIncome: toSafeInt(reportRow.totalIncomeCents),
			operatingExpense: toSafeInt(reportRow.operatingExpenseCents),
			fixedExpenses: toSafeInt(reportRow.fixedExpensesCents),
			totalCost: toSafeInt(reportRow.totalCostCents),
			netProfit: toSafeInt(reportRow.netProfitCents),
			netProfitPercent:
				reportRow.netProfitPercentHundredths !== null
					? toSafeInt(reportRow.netProfitPercentHundredths) / 100
					: null,
		},
		canadaProfitsCents: reportRow.canadaProfitsCents,
		reimbursementsInputCents: reportRow.reimbursementsInputCents,
		fixedExpenses,
		doneAt: reportRow.doneAt ? reportRow.doneAt.toISOString() : null,
	};

	const statusBadges = buildStatusBadges(
		statusRows.map((row) => ({
			status: row.status,
			orderCount: toSafeInt(row.orderCount),
		})),
	);

	let statement: StatementModel;
	try {
		statement = buildStatementModel(
			summaryDto,
			costComponentTotals,
			statusBadges,
		);
	} catch (error) {
		if (error instanceof StatementConsistencyError) {
			logger.error(
				{
					reportId: reportRow.id,
					reason: error.message,
				},
				"Report export statement consistency check failed",
			);
			throw new AppError(
				500,
				"Report export failed due to an internal data consistency error",
				"INTERNAL_ERROR",
			);
		}
		throw error;
	}

	const counts = countRows[0];
	return {
		report: reportRow,
		statement,
		distinctOrderCount: toSafeInt(counts?.distinctOrderCount ?? 0n),
		totalLineCount: toSafeInt(counts?.totalLineCount ?? 0n),
	};
}

function buildCsvSummaryLines(params: {
	report: ExportReportRecord;
	statement: StatementModel;
	distinctOrderCount: number;
}): string {
	const { report, statement, distinctOrderCount } = params;
	const rows: Array<[string, string]> = [
		["Report Name", formatCsvTextField(report.name)],
		["Platform", formatCsvTextField(PLATFORM_LABELS[report.salesChannel])],
		["Start Date", formatDateOnly(report.dateFrom)],
		["End Date", formatDateOnly(report.dateTo)],
		["Status", report.status],
		["Order Count", String(distinctOrderCount)],
		["Total Sales", centsToDecimalString(statement.income.totalSalesCents)],
		[
			"Canada Profits",
			centsToDecimalString(statement.income.canadaProfitsCents),
		],
		[
			"Reimbursements",
			centsToDecimalString(statement.income.reimbursementsCents),
		],
		["Total Income", centsToDecimalString(statement.income.totalIncomeCents)],
		["Seller Fees", centsToDecimalString(statement.costs.sellerFeeCents)],
		["COGS", centsToDecimalString(statement.costs.cogsCents)],
		["Prep & Label", centsToDecimalString(statement.costs.prepAndLabelCents)],
		[
			"Channel Inbound",
			centsToDecimalString(statement.costs.channelInboundCents),
		],
		["Shipping Cost", centsToDecimalString(statement.costs.shippingCostCents)],
		[
			"Inbound Warehouse",
			centsToDecimalString(statement.costs.inboundWarehouseCents),
		],
		["Other Costs", centsToDecimalString(statement.costs.otherCostsCents)],
		["Total Cost", centsToDecimalString(statement.costs.totalCostCents)],
	];

	for (const expense of statement.fixedExpenses.items) {
		rows.push([
			formatCsvTextField(`Fixed Expense: ${expense.label}`),
			centsToDecimalString(expense.amountCents),
		]);
	}

	rows.push(
		[
			"Fixed Expenses",
			centsToDecimalString(statement.fixedExpenses.totalFixedExpensesCents),
		],
		[
			"Operating Expense",
			centsToDecimalString(statement.summary.operatingExpenseCents),
		],
		["Net Profits", centsToDecimalString(statement.summary.netProfitCents)],
		[
			"% Net Profits",
			formatPercentTwoDecimals(statement.summary.netProfitPercent),
		],
	);

	const headerLine = [
		"Report Summary",
		"",
		...rows.map(([label, value]) => `${label},${value}`),
		"",
		"All Orders Data",
		[
			"Order ID",
			"Order Date",
			"Status",
			"Product Name",
			"Variant Name",
			"SKU",
			"Quantity",
			"Selling Price",
			"Discount",
			"Incentive",
			"Total Sales",
			"Seller Fees",
			"COGS",
			"Prep & Label",
			"Channel Inbound",
			"Shipping Cost",
			"Inbound Warehouse",
			"Other Costs",
			"Total Cost",
			"Gross Profit",
			"Gross Profit %",
		].join(","),
	].join(CRLF);

	return `${UTF8_BOM}${headerLine}${CRLF}`;
}

function formatCsvOrderLine(
	row: RawExportOrderLineRow,
	salesChannel: SalesChannel,
): string {
	const computed = calculateExportOrderLine({
		status: row.status,
		salesChannel,
		priceCents: row.priceCents,
		quantity: row.quantity,
		discountCents: row.discountCents,
		incentiveCents: row.incentiveCents,
		snapshotSalesPriceCents: row.snapshotSalesPriceCents,
		costs: {
			cogs: row.cogs,
			prepAndLabel: row.prepAndLabel,
			channelInbound: row.channelInbound,
			shippingCost: row.shippingCost,
			inboundWarehouse: row.inboundWarehouse,
			otherCosts: row.otherCosts,
		},
	});

	return [
		formatCsvTextField(row.orderId),
		formatDateOnly(row.orderDate),
		formatCsvTextField(row.status),
		formatCsvTextField(row.productName),
		formatCsvTextField(row.variantName ?? ""),
		formatCsvTextField(row.sku),
		String(row.quantity),
		centsToDecimalString(row.priceCents),
		centsToDecimalString(row.discountCents),
		centsToDecimalString(row.incentiveCents),
		centsToDecimalString(computed.totalSalesCents),
		centsToDecimalString(computed.sellerFeeCents),
		centsToDecimalString(computed.cogsCents),
		centsToDecimalString(computed.prepAndLabelCents),
		centsToDecimalString(computed.channelInboundCents),
		centsToDecimalString(computed.shippingCostCents),
		centsToDecimalString(computed.inboundWarehouseCents),
		centsToDecimalString(computed.otherCostsCents),
		centsToDecimalString(computed.totalCostCents),
		centsToDecimalString(computed.grossProfitCents),
		escapeCsvField(formatPercentTwoDecimals(computed.grossProfitPercent)),
	].join(",");
}

async function waitForDrainOrClose(res: Response): Promise<boolean> {
	return new Promise<boolean>((resolve) => {
		const onDrain = () => {
			cleanup();
			resolve(true);
		};
		const onClose = () => {
			cleanup();
			resolve(false);
		};
		const cleanup = () => {
			res.off("drain", onDrain);
			res.off("close", onClose);
		};
		res.once("drain", onDrain);
		res.once("close", onClose);
	});
}

export async function streamReportCsvExport(
	db: PrismaClient,
	req: Request,
	res: Response,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
	testHooks?: ExportTestHooks,
): Promise<void> {
	const startedAt = Date.now();
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const releaseSlot = acquireCsvConcurrencySlot(params.userId);
	let clientDisconnected = false;
	const markDisconnected = () => {
		if (!res.writableEnded) {
			clientDisconnected = true;
		}
	};
	req.on("aborted", markDisconnected);
	res.on("close", markDisconnected);

	let bytesWritten = 0;
	let streamedLines = 0;

	try {
		await db.$transaction(
			async (tx) => {
				await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");

				const loaded = await loadExportStatementTx(tx, {
					workspaceId: workspace.id,
					reportId: params.reportId,
				});

				if (testHooks?.afterSummary) {
					await testHooks.afterSummary();
				}

				const expectedLineCount = testHooks?.forceExpectedLineCountMismatch
					? loaded.totalLineCount + 1
					: loaded.totalLineCount;

				if (clientDisconnected) {
					return;
				}

				res.status(200);
				res.setHeader("Content-Type", "text/csv; charset=utf-8");
				res.setHeader("Cache-Control", "no-store");
				res.setHeader("X-Content-Type-Options", "nosniff");
				res.setHeader(
					"Content-Disposition",
					buildAttachmentContentDisposition(loaded.report.name, "csv"),
				);

				const headerBlock = buildCsvSummaryLines({
					report: loaded.report,
					statement: loaded.statement,
					distinctOrderCount: loaded.distinctOrderCount,
				});
				bytesWritten += Buffer.byteLength(headerBlock, "utf8");
				if (!res.write(headerBlock, "utf8")) {
					const ok = await waitForDrainOrClose(res);
					if (!ok) {
						clientDisconnected = true;
						return;
					}
				}

				let lastOrderDate: Date | null = null;
				let lastId: string | null = null;

				while (!clientDisconnected) {
					const batch: RawExportOrderLineRow[] = await tx.$queryRaw<
						RawExportOrderLineRow[]
					>(
						lastOrderDate === null || lastId === null
							? Prisma.sql`
								SELECT
									r."id",
									r."orderId",
									r."orderDate",
									r."status",
									r."productName",
									v."name" AS "variantName",
									r."sku",
									r."quantity",
									r."priceCents",
									r."discountCents",
									r."incentiveCents",
									rvc."salesPriceCents" AS "snapshotSalesPriceCents",
									rvc."cogs",
									rvc."prepAndLabel",
									rvc."channelInbound",
									rvc."shippingCost",
									rvc."inboundWarehouse",
									rvc."otherCosts"
								FROM "report_order_line" r
								JOIN "variant" v ON v."id" = r."variantId"
								JOIN "report_variant_cost" rvc
									ON rvc."reportId" = r."reportId"
									AND rvc."variantId" = r."variantId"
								WHERE r."reportId" = ${params.reportId}::uuid
									AND r."workspaceId" = ${workspace.id}::uuid
								ORDER BY r."orderDate" ASC, r."id" ASC
								LIMIT ${CSV_BATCH_SIZE}
							`
							: Prisma.sql`
								SELECT
									r."id",
									r."orderId",
									r."orderDate",
									r."status",
									r."productName",
									v."name" AS "variantName",
									r."sku",
									r."quantity",
									r."priceCents",
									r."discountCents",
									r."incentiveCents",
									rvc."salesPriceCents" AS "snapshotSalesPriceCents",
									rvc."cogs",
									rvc."prepAndLabel",
									rvc."channelInbound",
									rvc."shippingCost",
									rvc."inboundWarehouse",
									rvc."otherCosts"
								FROM "report_order_line" r
								JOIN "variant" v ON v."id" = r."variantId"
								JOIN "report_variant_cost" rvc
									ON rvc."reportId" = r."reportId"
									AND rvc."variantId" = r."variantId"
								WHERE r."reportId" = ${params.reportId}::uuid
									AND r."workspaceId" = ${workspace.id}::uuid
									AND (r."orderDate", r."id") > (${lastOrderDate}::date, ${lastId}::uuid)
								ORDER BY r."orderDate" ASC, r."id" ASC
								LIMIT ${CSV_BATCH_SIZE}
							`,
					);

					if (batch.length === 0 || clientDisconnected) {
						break;
					}

					const lines = batch.map((row) =>
						formatCsvOrderLine(row, loaded.report.salesChannel),
					);
					const chunk = `${lines.join(CRLF)}${CRLF}`;
					bytesWritten += Buffer.byteLength(chunk, "utf8");
					streamedLines += batch.length;

					const lastRow = batch[batch.length - 1];
					if (lastRow) {
						lastOrderDate = lastRow.orderDate;
						lastId = lastRow.id;
					}

					if (!res.write(chunk, "utf8")) {
						const ok = await waitForDrainOrClose(res);
						if (!ok) {
							clientDisconnected = true;
							break;
						}
					}

					if (batch.length < CSV_BATCH_SIZE) {
						break;
					}
				}

				if (clientDisconnected) {
					logger.info(
						{
							reportId: params.reportId,
							format: "csv",
							rowCount: streamedLines,
							durationMs: Date.now() - startedAt,
							bytesWritten,
						},
						"Report CSV export aborted by client",
					);
					return;
				}

				if (streamedLines !== expectedLineCount) {
					logger.error(
						{
							reportId: params.reportId,
							expectedLineCount,
							streamedLines,
						},
						"Report CSV export line count mismatch",
					);
					res.destroy(new Error("Report CSV export line count mismatch"));
					return;
				}

				await new Promise<void>((resolve) => {
					res.end(resolve);
				});

				logger.info(
					{
						reportId: params.reportId,
						format: "csv",
						rowCount: streamedLines,
						durationMs: Date.now() - startedAt,
						bytesWritten,
					},
					"Report CSV export completed",
				);
			},
			{
				isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
				timeout: EXPORT_ROUTE_TIMEOUT_MS,
				maxWait: 10_000,
			},
		);
	} catch (error) {
		if (res.headersSent) {
			logger.error(
				{
					reportId: params.reportId,
					format: "csv",
					rowCount: streamedLines,
					durationMs: Date.now() - startedAt,
					bytesWritten,
				},
				"Report CSV export failed mid-stream",
			);
			if (!res.destroyed) {
				res.destroy(
					error instanceof Error ? error : new Error("Export failed"),
				);
			}
			return;
		}
		throw error;
	} finally {
		req.off("aborted", markDisconnected);
		res.off("close", markDisconnected);
		releaseSlot();
	}
}

export async function exportReportPdf(
	db: PrismaClient,
	res: Response,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<void> {
	const startedAt = Date.now();
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const { report, statement } = await db.$transaction(
		async (tx) => {
			await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
			return loadExportStatementTx(tx, {
				workspaceId: workspace.id,
				reportId: params.reportId,
			});
		},
		{
			isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
			timeout: 30_000,
			maxWait: 10_000,
		},
	);

	const pdfBuffer = await generateReportPdfBuffer({
		workspaceName: report.workspaceName,
		reportName: report.name,
		salesChannel: report.salesChannel,
		dateFrom: formatDateOnly(report.dateFrom),
		dateTo: formatDateOnly(report.dateTo),
		statement,
	});

	res.status(200);
	res.setHeader("Content-Type", "application/pdf");
	res.setHeader("Cache-Control", "no-store");
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.setHeader(
		"Content-Disposition",
		buildAttachmentContentDisposition(report.name, "pdf"),
	);
	res.send(pdfBuffer);

	logger.info(
		{
			reportId: params.reportId,
			format: "pdf",
			rowCount: 0,
			durationMs: Date.now() - startedAt,
			bytesWritten: pdfBuffer.length,
		},
		"Report PDF export completed",
	);
}

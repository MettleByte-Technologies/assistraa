import {
	type AccountType,
	type CreateReportFixedExpenseInput,
	calculateReportTotals,
	calculateReportVariantUnitCost,
	type PatchReportSummaryInputsInput,
	REPORT_MAX_FIXED_EXPENSES,
	type ReportDto,
	type ReportFixedExpenseDto,
	type ReportImportStatus,
	type ReportStatus,
	type ReportSummaryDto,
	type Role,
	type SalesChannel,
	type UpdateReportFixedExpenseInput,
} from "@workspace/shared";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import { evaluateWorkspaceAccess } from "../../lib/policy";
import { resolveWorkspaceCatalogAccess } from "../catalog/catalog-lookup";
import { toSafeInt } from "./reports.costs";
import { toReportDto } from "./reports.service";

interface LockedReportRow {
	id: string;
	workspaceId: string;
	name: string;
	salesChannel: SalesChannel;
	dateFrom: Date;
	dateTo: Date;
	status: ReportStatus;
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
	createdById: string;
	createdAt: Date;
	updatedAt: Date;
}

interface RawFixedExpenseRow {
	id: string;
	reportId: string;
	name: string;
	amountCents: number;
	createdAt: Date;
	updatedAt: Date;
}

function toFixedExpenseDto(row: RawFixedExpenseRow): ReportFixedExpenseDto {
	return {
		id: row.id,
		reportId: row.reportId,
		name: row.name,
		amountCents: row.amountCents,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

async function lockReportTx(
	tx: Prisma.TransactionClient,
	params: {
		workspaceId: string;
		reportId: string;
		lockMode: "FOR SHARE" | "FOR UPDATE";
	},
): Promise<LockedReportRow> {
	const lockSql =
		params.lockMode === "FOR UPDATE"
			? Prisma.sql`FOR UPDATE`
			: Prisma.sql`FOR SHARE`;

	const rows = await tx.$queryRaw<LockedReportRow[]>(
		Prisma.sql`
			SELECT
				"id",
				"workspaceId",
				"name",
				"salesChannel",
				"dateFrom",
				"dateTo",
				"status",
				"canadaProfitsCents",
				"reimbursementsInputCents",
				"totalSalesCents",
				"reimbursementsCents",
				"totalIncomeCents",
				"operatingExpenseCents",
				"fixedExpensesCents",
				"totalCostCents",
				"netProfitCents",
				"netProfitPercentHundredths",
				"doneAt",
				"createdById",
				"createdAt",
				"updatedAt"
			FROM "report"
			WHERE "id" = ${params.reportId}::uuid
				AND "workspaceId" = ${params.workspaceId}::uuid
			${lockSql}
		`,
	);

	const report = rows[0];
	if (!report) {
		throw new AppError(404, "Report not found");
	}
	return report;
}

async function getLatestImportStatusTx(
	tx: Prisma.TransactionClient | PrismaClient,
	reportId: string,
): Promise<{ id: string; status: ReportImportStatus } | null> {
	const rows = await tx.$queryRaw<
		Array<{ id: string; status: ReportImportStatus }>
	>(
		Prisma.sql`
			SELECT "id", "status"::text AS "status"
			FROM "report_import"
			WHERE "reportId" = ${reportId}::uuid
			ORDER BY "startedAt" DESC
			LIMIT 1
		`,
	);
	return rows[0] ?? null;
}

async function listFixedExpensesTx(
	tx: Prisma.TransactionClient | PrismaClient,
	params: { workspaceId: string; reportId: string },
): Promise<ReportFixedExpenseDto[]> {
	const rows = await tx.$queryRaw<RawFixedExpenseRow[]>(
		Prisma.sql`
			SELECT "id", "reportId", "name", "amountCents", "createdAt", "updatedAt"
			FROM "report_fixed_expense"
			WHERE "reportId" = ${params.reportId}::uuid
				AND "workspaceId" = ${params.workspaceId}::uuid
			ORDER BY "createdAt" ASC, "id" ASC
		`,
	);
	return rows.map(toFixedExpenseDto);
}

interface RawLiveAggRow {
	variantId: string;
	lineCount: number;
	variantSales: string;
	units: string;
	hasCostSnapshot: boolean;
	salesPriceCents: number;
	cogs: number;
	prepAndLabel: number;
	channelInbound: number;
	shippingCost: number;
	inboundWarehouse: number;
	otherCosts: number;
	fixedExpensesSum: string;
}

async function computeOrderLineAndCostTotalsTx(
	tx: Prisma.TransactionClient | PrismaClient,
	params: {
		workspaceId: string;
		reportId: string;
		salesChannel: SalesChannel;
	},
): Promise<{
	hasLines: boolean;
	totalSales: number;
	totalCost: number;
	fixedExpensesSum: number;
}> {
	const rows = await tx.$queryRaw<RawLiveAggRow[]>(
		Prisma.sql`
			WITH variant_agg AS (
				SELECT
					r."variantId",
					COUNT(*)::int AS "lineCount",
					COALESCE(SUM(
						((r."priceCents"::numeric + CASE WHEN r."salesChannel" = 'WALMART' THEN r."incentiveCents"::numeric ELSE 0::numeric END) * r."quantity"::numeric - r."discountCents"::numeric)
						* CASE WHEN r."statusKey" IN ('cancelled', 'canceled') THEN -1::numeric ELSE 1::numeric END
					), 0)::numeric(38, 0)::text AS "variantSales",
					COALESCE(SUM(
						CASE WHEN r."statusKey" IN ('cancelled', 'canceled')
							THEN -r."quantity"::numeric
							ELSE r."quantity"::numeric
						END
					), 0)::numeric(38, 0)::text AS "units"
				FROM "report_order_line" r
				WHERE r."reportId" = ${params.reportId}::uuid
					AND r."workspaceId" = ${params.workspaceId}::uuid
				GROUP BY r."variantId"
			)
			SELECT
				va."variantId",
				va."lineCount",
				va."variantSales",
				va."units",
				(rvc."id" IS NOT NULL) AS "hasCostSnapshot",
				COALESCE(rvc."salesPriceCents", 0) AS "salesPriceCents",
				COALESCE(rvc."cogs", 0) AS "cogs",
				COALESCE(rvc."prepAndLabel", 0) AS "prepAndLabel",
				COALESCE(rvc."channelInbound", 0) AS "channelInbound",
				COALESCE(rvc."shippingCost", 0) AS "shippingCost",
				COALESCE(rvc."inboundWarehouse", 0) AS "inboundWarehouse",
				COALESCE(rvc."otherCosts", 0) AS "otherCosts",
				(
					SELECT COALESCE(SUM("amountCents"), 0)::numeric(38, 0)::text
					FROM "report_fixed_expense"
					WHERE "reportId" = ${params.reportId}::uuid
						AND "workspaceId" = ${params.workspaceId}::uuid
				) AS "fixedExpensesSum"
			FROM variant_agg va
			LEFT JOIN "report_variant_cost" rvc
				ON rvc."reportId" = ${params.reportId}::uuid
				AND rvc."variantId" = va."variantId"
		`,
	);

	let hasLines = false;
	let totalSalesBig = 0n;
	let totalCostBig = 0n;

	for (const row of rows) {
		if (row.lineCount > 0) {
			hasLines = true;
		}
		totalSalesBig += BigInt(row.variantSales);
		if (row.hasCostSnapshot) {
			const { totalCost } = calculateReportVariantUnitCost({
				channel: params.salesChannel,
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
			const signedUnits = toSafeInt(row.units);
			totalCostBig += BigInt(signedUnits) * BigInt(totalCost);
		}
	}

	return {
		hasLines,
		totalSales: toSafeInt(totalSalesBig),
		totalCost: toSafeInt(totalCostBig),
		fixedExpensesSum: toSafeInt(rows[0]?.fixedExpensesSum ?? "0"),
	};
}

async function computeLiveSummaryTx(
	tx: Prisma.TransactionClient | PrismaClient,
	params: {
		workspaceId: string;
		report: Pick<
			LockedReportRow,
			"id" | "salesChannel" | "canadaProfitsCents" | "reimbursementsInputCents"
		>;
	},
): Promise<ReportSummaryDto> {
	const [agg, fixedExpenses] = await Promise.all([
		computeOrderLineAndCostTotalsTx(tx, {
			workspaceId: params.workspaceId,
			reportId: params.report.id,
			salesChannel: params.report.salesChannel,
		}),
		listFixedExpensesTx(tx, {
			workspaceId: params.workspaceId,
			reportId: params.report.id,
		}),
	]);

	const totalSales = agg.totalSales;
	const totalCost = agg.totalCost;
	let fixedExpensesBig = 0n;
	for (const expense of fixedExpenses) {
		fixedExpensesBig += BigInt(expense.amountCents);
	}
	const fixedExpensesSum = toSafeInt(fixedExpensesBig);

	const computed = calculateReportTotals({
		totalSales,
		totalCost,
		canadaProfits: params.report.canadaProfitsCents,
		reimbursementsInput: params.report.reimbursementsInputCents,
		fixedExpenses: fixedExpensesSum,
	});

	return {
		totals: {
			totalSales,
			reimbursements: computed.reimbursements,
			totalIncome: computed.totalIncome,
			operatingExpense: computed.operatingExpense,
			fixedExpenses: fixedExpensesSum,
			totalCost,
			netProfit: computed.netProfit,
			netProfitPercent: computed.netProfitPercent,
		},
		canadaProfitsCents: params.report.canadaProfitsCents,
		reimbursementsInputCents: params.report.reimbursementsInputCents,
		fixedExpenses,
		doneAt: null,
	};
}

export async function listReportFixedExpenses(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<ReportFixedExpenseDto[]> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const report = await db.report.findFirst({
		where: { id: params.reportId, workspaceId: workspace.id },
		select: { id: true },
	});
	if (!report) {
		throw new AppError(404, "Report not found");
	}

	return listFixedExpensesTx(db, {
		workspaceId: workspace.id,
		reportId: params.reportId,
	});
}

const fixedExpenseCreateLocks = new Map<string, Promise<void>>();

async function withReportFixedExpenseCreateLock<T>(
	reportId: string,
	fn: () => Promise<T>,
): Promise<T> {
	const previous = fixedExpenseCreateLocks.get(reportId) ?? Promise.resolve();
	let release!: () => void;
	const current = new Promise<void>((resolve) => {
		release = resolve;
	});
	const tail = previous.then(() => current);
	fixedExpenseCreateLocks.set(reportId, tail);

	try {
		await previous;
		return await fn();
	} finally {
		release();
		if (fixedExpenseCreateLocks.get(reportId) === tail) {
			fixedExpenseCreateLocks.delete(reportId);
		}
	}
}

interface FixedExpenseMutationRow {
	reportId: string | null;
	reportStatus: ReportStatus | null;
	latestImportStatus: ReportImportStatus | null;
	expenseCount: number | null;
	expenseId: string | null;
	expenseReportId: string | null;
	expenseName: string | null;
	expenseAmountCents: number | null;
	expenseCreatedAt: Date | null;
	expenseUpdatedAt: Date | null;
}

export async function createReportFixedExpense(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		input: CreateReportFixedExpenseInput;
	},
): Promise<ReportFixedExpenseDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	return withReportFixedExpenseCreateLock(params.reportId, async () => {
		const rows = await db.$queryRaw<FixedExpenseMutationRow[]>(
			Prisma.sql`
				WITH locked_report AS (
					SELECT "id", "status"
					FROM "report"
					WHERE "id" = ${params.reportId}::uuid
						AND "workspaceId" = ${workspace.id}::uuid
					FOR UPDATE
				),
				latest_import AS (
					SELECT li."status"::text AS "status"
					FROM "report_import" li
					JOIN locked_report r ON r."id" = li."reportId"
					ORDER BY li."startedAt" DESC
					LIMIT 1
				),
				expense_count AS (
					SELECT COUNT(*)::int AS "count"
					FROM "report_fixed_expense" fe
					JOIN locked_report r ON r."id" = fe."reportId"
					WHERE fe."workspaceId" = ${workspace.id}::uuid
				),
				inserted AS (
					INSERT INTO "report_fixed_expense" (
						"id",
						"reportId",
						"workspaceId",
						"name",
						"amountCents",
						"createdAt",
						"updatedAt"
					)
					SELECT
						uuidv7(),
						r."id",
						${workspace.id}::uuid,
						${params.input.name},
						${params.input.amount},
						now(),
						now()
					FROM locked_report r
					JOIN latest_import li ON true
					CROSS JOIN expense_count ec
					WHERE r."status" = 'DRAFT'::"ReportStatus"
						AND li."status" = 'COMPLETED'
						AND ec."count" < ${REPORT_MAX_FIXED_EXPENSES}
					RETURNING "id", "reportId", "name", "amountCents", "createdAt", "updatedAt"
				)
				SELECT
					(SELECT r."id" FROM locked_report r) AS "reportId",
					(SELECT r."status"::text FROM locked_report r) AS "reportStatus",
					(SELECT li."status" FROM latest_import li) AS "latestImportStatus",
					(SELECT ec."count" FROM expense_count ec) AS "expenseCount",
					i."id" AS "expenseId",
					i."reportId" AS "expenseReportId",
					i."name" AS "expenseName",
					i."amountCents" AS "expenseAmountCents",
					i."createdAt" AS "expenseCreatedAt",
					i."updatedAt" AS "expenseUpdatedAt"
				FROM (SELECT 1) AS _probe
				LEFT JOIN inserted i ON true
			`,
		);

		const row = rows[0];
		if (!row?.reportId || !row.reportStatus) {
			throw new AppError(404, "Report not found");
		}
		if (row.reportStatus !== "DRAFT") {
			throw new AppError(
				409,
				"Fixed expenses can only be added on DRAFT reports",
				"CONFLICT",
			);
		}
		if (row.latestImportStatus !== "COMPLETED") {
			throw new AppError(
				409,
				"Report can only be modified after the latest import completes",
				"CONFLICT",
			);
		}
		if ((row.expenseCount ?? 0) >= REPORT_MAX_FIXED_EXPENSES) {
			throw new AppError(
				400,
				`A report can have at most ${REPORT_MAX_FIXED_EXPENSES} fixed expenses`,
				"MAX_FIXED_EXPENSES",
			);
		}
		if (
			!row.expenseId ||
			!row.expenseReportId ||
			row.expenseName === null ||
			row.expenseAmountCents === null ||
			!row.expenseCreatedAt ||
			!row.expenseUpdatedAt
		) {
			throw new AppError(500, "Failed to create fixed expense");
		}

		return toFixedExpenseDto({
			id: row.expenseId,
			reportId: row.expenseReportId,
			name: row.expenseName,
			amountCents: row.expenseAmountCents,
			createdAt: row.expenseCreatedAt,
			updatedAt: row.expenseUpdatedAt,
		});
	});
}

export async function updateReportFixedExpense(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		expenseId: string;
		input: UpdateReportFixedExpenseInput;
	},
): Promise<ReportFixedExpenseDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const sets: Prisma.Sql[] = [];
	if (params.input.name !== undefined) {
		sets.push(Prisma.sql`"name" = ${params.input.name}`);
	}
	if (params.input.amount !== undefined) {
		sets.push(Prisma.sql`"amountCents" = ${params.input.amount}`);
	}
	sets.push(Prisma.sql`"updatedAt" = now()`);

	const rows = await db.$queryRaw<FixedExpenseMutationRow[]>(
		Prisma.sql`
			WITH locked_report AS (
				SELECT "id", "status"
				FROM "report"
				WHERE "id" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				FOR SHARE
			),
			latest_import AS (
				SELECT li."status"::text AS "status"
				FROM "report_import" li
				JOIN locked_report r ON r."id" = li."reportId"
				ORDER BY li."startedAt" DESC
				LIMIT 1
			),
			updated AS (
				UPDATE "report_fixed_expense" fe
				SET ${Prisma.join(sets, ", ")}
				FROM locked_report r, latest_import li
				WHERE fe."id" = ${params.expenseId}::uuid
					AND fe."reportId" = r."id"
					AND fe."workspaceId" = ${workspace.id}::uuid
					AND r."status" = 'DRAFT'::"ReportStatus"
					AND li."status" = 'COMPLETED'
				RETURNING fe."id", fe."reportId", fe."name", fe."amountCents", fe."createdAt", fe."updatedAt"
			)
			SELECT
				(SELECT r."id" FROM locked_report r) AS "reportId",
				(SELECT r."status"::text FROM locked_report r) AS "reportStatus",
				(SELECT li."status" FROM latest_import li) AS "latestImportStatus",
				NULL::int AS "expenseCount",
				u."id" AS "expenseId",
				u."reportId" AS "expenseReportId",
				u."name" AS "expenseName",
				u."amountCents" AS "expenseAmountCents",
				u."createdAt" AS "expenseCreatedAt",
				u."updatedAt" AS "expenseUpdatedAt"
			FROM (SELECT 1) AS _probe
			LEFT JOIN updated u ON true
		`,
	);

	const row = rows[0];
	if (!row?.reportId || !row.reportStatus) {
		throw new AppError(404, "Report not found");
	}
	if (row.reportStatus !== "DRAFT") {
		throw new AppError(
			409,
			"Fixed expenses can only be edited on DRAFT reports",
			"CONFLICT",
		);
	}
	if (row.latestImportStatus !== "COMPLETED") {
		throw new AppError(
			409,
			"Report can only be modified after the latest import completes",
			"CONFLICT",
		);
	}
	if (
		!row.expenseId ||
		!row.expenseReportId ||
		row.expenseName === null ||
		row.expenseAmountCents === null ||
		!row.expenseCreatedAt ||
		!row.expenseUpdatedAt
	) {
		throw new AppError(404, "Fixed expense not found");
	}

	return toFixedExpenseDto({
		id: row.expenseId,
		reportId: row.expenseReportId,
		name: row.expenseName,
		amountCents: row.expenseAmountCents,
		createdAt: row.expenseCreatedAt,
		updatedAt: row.expenseUpdatedAt,
	});
}

export async function deleteReportFixedExpense(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		expenseId: string;
	},
): Promise<void> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const rows = await db.$queryRaw<
		Array<{
			reportId: string | null;
			reportStatus: ReportStatus | null;
			latestImportStatus: ReportImportStatus | null;
			deletedId: string | null;
		}>
	>(
		Prisma.sql`
			WITH locked_report AS (
				SELECT "id", "status"
				FROM "report"
				WHERE "id" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				FOR SHARE
			),
			latest_import AS (
				SELECT li."status"::text AS "status"
				FROM "report_import" li
				JOIN locked_report r ON r."id" = li."reportId"
				ORDER BY li."startedAt" DESC
				LIMIT 1
			),
			deleted AS (
				DELETE FROM "report_fixed_expense" fe
				USING locked_report r, latest_import li
				WHERE fe."id" = ${params.expenseId}::uuid
					AND fe."reportId" = r."id"
					AND fe."workspaceId" = ${workspace.id}::uuid
					AND r."status" = 'DRAFT'::"ReportStatus"
					AND li."status" = 'COMPLETED'
				RETURNING fe."id"
			)
			SELECT
				(SELECT r."id" FROM locked_report r) AS "reportId",
				(SELECT r."status"::text FROM locked_report r) AS "reportStatus",
				(SELECT li."status" FROM latest_import li) AS "latestImportStatus",
				(SELECT d."id" FROM deleted d) AS "deletedId"
		`,
	);

	const row = rows[0];
	if (!row?.reportId || !row.reportStatus) {
		throw new AppError(404, "Report not found");
	}
	if (row.reportStatus !== "DRAFT") {
		throw new AppError(
			409,
			"Fixed expenses can only be deleted on DRAFT reports",
			"CONFLICT",
		);
	}
	if (row.latestImportStatus !== "COMPLETED") {
		throw new AppError(
			409,
			"Report can only be modified after the latest import completes",
			"CONFLICT",
		);
	}
	if (!row.deletedId) {
		throw new AppError(404, "Fixed expense not found");
	}
}

export async function patchReportSummaryInputs(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		input: PatchReportSummaryInputsInput;
	},
): Promise<ReportSummaryDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const sets: Prisma.Sql[] = [];
	if (params.input.canadaProfitsCents !== undefined) {
		sets.push(
			Prisma.sql`"canadaProfitsCents" = ${params.input.canadaProfitsCents}`,
		);
	}
	if (params.input.reimbursementsInputCents !== undefined) {
		sets.push(
			Prisma.sql`"reimbursementsInputCents" = ${params.input.reimbursementsInputCents}`,
		);
	}
	sets.push(Prisma.sql`"updatedAt" = now()`);

	const rows = await db.$queryRaw<
		Array<{
			probeReportId: string | null;
			probeReportStatus: ReportStatus | null;
			latestImportStatus: ReportImportStatus | null;
			id: string | null;
			workspaceId: string | null;
			name: string | null;
			salesChannel: SalesChannel | null;
			dateFrom: Date | null;
			dateTo: Date | null;
			status: ReportStatus | null;
			canadaProfitsCents: number | null;
			reimbursementsInputCents: number | null;
			totalSalesCents: bigint | null;
			reimbursementsCents: bigint | null;
			totalIncomeCents: bigint | null;
			operatingExpenseCents: bigint | null;
			fixedExpensesCents: bigint | null;
			totalCostCents: bigint | null;
			netProfitCents: bigint | null;
			netProfitPercentHundredths: bigint | null;
			doneAt: Date | null;
			createdById: string | null;
			createdAt: Date | null;
			updatedAt: Date | null;
		}>
	>(
		Prisma.sql`
			WITH locked_report AS (
				SELECT "id", "status"
				FROM "report"
				WHERE "id" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				FOR UPDATE
			),
			latest_import AS (
				SELECT li."status"::text AS "status"
				FROM "report_import" li
				JOIN locked_report r ON r."id" = li."reportId"
				ORDER BY li."startedAt" DESC
				LIMIT 1
			),
			updated AS (
				UPDATE "report" rep
				SET ${Prisma.join(sets, ", ")}
				FROM locked_report r, latest_import li
				WHERE rep."id" = r."id"
					AND rep."workspaceId" = ${workspace.id}::uuid
					AND r."status" = 'DRAFT'::"ReportStatus"
					AND li."status" = 'COMPLETED'
				RETURNING
					rep."id",
					rep."workspaceId",
					rep."name",
					rep."salesChannel",
					rep."dateFrom",
					rep."dateTo",
					rep."status",
					rep."canadaProfitsCents",
					rep."reimbursementsInputCents",
					rep."totalSalesCents",
					rep."reimbursementsCents",
					rep."totalIncomeCents",
					rep."operatingExpenseCents",
					rep."fixedExpensesCents",
					rep."totalCostCents",
					rep."netProfitCents",
					rep."netProfitPercentHundredths",
					rep."doneAt",
					rep."createdById",
					rep."createdAt",
					rep."updatedAt"
			)
			SELECT
				(SELECT r."id" FROM locked_report r) AS "probeReportId",
				(SELECT r."status"::text FROM locked_report r) AS "probeReportStatus",
				(SELECT li."status" FROM latest_import li) AS "latestImportStatus",
				u."id",
				u."workspaceId",
				u."name",
				u."salesChannel",
				u."dateFrom",
				u."dateTo",
				u."status",
				u."canadaProfitsCents",
				u."reimbursementsInputCents",
				u."totalSalesCents",
				u."reimbursementsCents",
				u."totalIncomeCents",
				u."operatingExpenseCents",
				u."fixedExpensesCents",
				u."totalCostCents",
				u."netProfitCents",
				u."netProfitPercentHundredths",
				u."doneAt",
				u."createdById",
				u."createdAt",
				u."updatedAt"
			FROM (SELECT 1) AS _probe
			LEFT JOIN updated u ON true
		`,
	);

	const row = rows[0];
	if (!row?.probeReportId || !row.probeReportStatus) {
		throw new AppError(404, "Report not found");
	}
	if (row.probeReportStatus !== "DRAFT") {
		throw new AppError(
			409,
			"Summary inputs can only be edited on DRAFT reports",
			"CONFLICT",
		);
	}
	if (row.latestImportStatus !== "COMPLETED") {
		throw new AppError(
			409,
			"Report can only be modified after the latest import completes",
			"CONFLICT",
		);
	}
	if (
		!row.id ||
		!row.salesChannel ||
		row.canadaProfitsCents === null ||
		row.reimbursementsInputCents === null
	) {
		throw new AppError(404, "Report not found");
	}

	return computeLiveSummaryTx(db, {
		workspaceId: workspace.id,
		report: {
			id: row.id,
			salesChannel: row.salesChannel,
			canadaProfitsCents: row.canadaProfitsCents,
			reimbursementsInputCents: row.reimbursementsInputCents,
		},
	});
}

export async function getReportSummary(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<ReportSummaryDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const report = await db.report.findFirst({
		where: { id: params.reportId, workspaceId: workspace.id },
		select: {
			id: true,
			salesChannel: true,
			status: true,
			canadaProfitsCents: true,
			reimbursementsInputCents: true,
			totalSalesCents: true,
			reimbursementsCents: true,
			totalIncomeCents: true,
			operatingExpenseCents: true,
			fixedExpensesCents: true,
			totalCostCents: true,
			netProfitCents: true,
			netProfitPercentHundredths: true,
			doneAt: true,
		},
	});
	if (!report) {
		throw new AppError(404, "Report not found");
	}

	if (report.status === "DONE") {
		const fixedExpenses = await listFixedExpensesTx(db, {
			workspaceId: workspace.id,
			reportId: report.id,
		});
		return {
			totals: {
				totalSales: toSafeInt(report.totalSalesCents),
				reimbursements: toSafeInt(report.reimbursementsCents),
				totalIncome: toSafeInt(report.totalIncomeCents),
				operatingExpense: toSafeInt(report.operatingExpenseCents),
				fixedExpenses: toSafeInt(report.fixedExpensesCents),
				totalCost: toSafeInt(report.totalCostCents),
				netProfit: toSafeInt(report.netProfitCents),
				netProfitPercent:
					report.netProfitPercentHundredths !== null
						? toSafeInt(report.netProfitPercentHundredths) / 100
						: null,
			},
			canadaProfitsCents: report.canadaProfitsCents,
			reimbursementsInputCents: report.reimbursementsInputCents,
			fixedExpenses,
			doneAt: report.doneAt ? report.doneAt.toISOString() : null,
		};
	}

	return computeLiveSummaryTx(db, {
		workspaceId: workspace.id,
		report,
	});
}

interface CompleteLockRow {
	accountType: AccountType | null;
	profileOrgId: string | null;
	memberRole: Role | null;
	workspaceId: string | null;
	workspaceOrgId: string | null;
	workspaceCreatedById: string | null;
	workspaceIsPersonal: boolean | null;
	workspaceDeletedAt: Date | null;
	hasWorkspaceMembership: boolean;
	workspaceMemberRole: Role | null;
	hasLineageAccess: boolean;
	reportId: string | null;
	name: string | null;
	salesChannel: SalesChannel | null;
	dateFrom: Date | null;
	dateTo: Date | null;
	status: ReportStatus | null;
	canadaProfitsCents: number | null;
	reimbursementsInputCents: number | null;
	createdById: string | null;
	createdAt: Date | null;
	updatedAt: Date | null;
	latestImportId: string | null;
	latestImportStatus: ReportImportStatus | null;
}

export async function completeReport(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<ReportDto> {
	return db.$transaction(async (tx) => {
		const [lockRow] = await tx.$queryRaw<CompleteLockRow[]>(
			Prisma.sql`
				WITH locked_report AS (
					SELECT
						"id",
						"workspaceId",
						"name",
						"salesChannel",
						"dateFrom",
						"dateTo",
						"status",
						"canadaProfitsCents",
						"reimbursementsInputCents",
						"createdById",
						"createdAt",
						"updatedAt"
					FROM "report"
					WHERE "id" = ${params.reportId}::uuid
						AND "workspaceId" = ${params.workspaceId}::uuid
					FOR UPDATE
				)
				SELECT
					p."accountType" AS "accountType",
					p."orgId" AS "profileOrgId",
					m."role" AS "memberRole",
					w."id" AS "workspaceId",
					w."orgId" AS "workspaceOrgId",
					w."createdById" AS "workspaceCreatedById",
					w."isPersonal" AS "workspaceIsPersonal",
					w."deletedAt" AS "workspaceDeletedAt",
					(wm."userId" IS NOT NULL) AS "hasWorkspaceMembership",
					wm."role" AS "workspaceMemberRole",
					CASE
						WHEN w."createdById" IS NOT NULL THEN EXISTS (
							SELECT 1
							FROM "invite_lineage" il
							WHERE il."descendantId" = w."createdById"
								AND il."ancestorId" = ${params.userId}::uuid
						)
						ELSE false
					END AS "hasLineageAccess",
					r."id" AS "reportId",
					r."name" AS "name",
					r."salesChannel" AS "salesChannel",
					r."dateFrom" AS "dateFrom",
					r."dateTo" AS "dateTo",
					r."status" AS "status",
					r."canadaProfitsCents" AS "canadaProfitsCents",
					r."reimbursementsInputCents" AS "reimbursementsInputCents",
					r."createdById" AS "createdById",
					r."createdAt" AS "createdAt",
					r."updatedAt" AS "updatedAt",
					li."id" AS "latestImportId",
					li."status"::text AS "latestImportStatus"
				FROM (SELECT 1) AS _probe
				LEFT JOIN "profile" p ON p."userId" = ${params.userId}::uuid
				LEFT JOIN "member" m
					ON m."userId" = ${params.userId}::uuid
					AND m."orgId" = p."orgId"
				LEFT JOIN "workspace" w ON w."id" = ${params.workspaceId}::uuid
				LEFT JOIN "workspace_member" wm
					ON wm."workspaceId" = w."id"
					AND wm."userId" = ${params.userId}::uuid
				LEFT JOIN locked_report r ON r."workspaceId" = w."id"
				LEFT JOIN LATERAL (
					SELECT "id", "status"
					FROM "report_import"
					WHERE "reportId" = r."id"
					ORDER BY "startedAt" DESC
					LIMIT 1
				) li ON true
			`,
		);

		if (!lockRow) {
			throw new AppError(404, "Report not found");
		}

		const access = evaluateWorkspaceAccess(params.userId, "report:write", {
			accountType: lockRow.accountType,
			profileOrgId: lockRow.profileOrgId,
			memberRole: lockRow.memberRole,
			workspaceId: lockRow.workspaceId,
			workspaceOrgId: lockRow.workspaceOrgId,
			workspaceCreatedById: lockRow.workspaceCreatedById,
			workspaceIsPersonal: lockRow.workspaceIsPersonal,
			workspaceDeletedAt: lockRow.workspaceDeletedAt,
			hasWorkspaceMembership: lockRow.hasWorkspaceMembership,
			workspaceMemberRole: lockRow.workspaceMemberRole,
			hasLineageAccess: lockRow.hasLineageAccess,
		});

		if (!lockRow.reportId || !lockRow.salesChannel || !lockRow.status) {
			throw new AppError(404, "Report not found");
		}
		if (lockRow.status !== "DRAFT") {
			throw new AppError(409, "Report is already completed", "CONFLICT");
		}
		if (!lockRow.latestImportId || lockRow.latestImportStatus !== "COMPLETED") {
			throw new AppError(
				409,
				"Report can only be modified after the latest import completes",
				"CONFLICT",
			);
		}

		const latestImport = {
			id: lockRow.latestImportId,
			status: lockRow.latestImportStatus,
		};

		const agg = await computeOrderLineAndCostTotalsTx(tx, {
			workspaceId: access.workspaceId,
			reportId: lockRow.reportId,
			salesChannel: lockRow.salesChannel,
		});

		if (!agg.hasLines) {
			throw new AppError(
				409,
				"Report must have at least one order line before saving",
				"CONFLICT",
			);
		}

		const computed = calculateReportTotals({
			totalSales: agg.totalSales,
			totalCost: agg.totalCost,
			canadaProfits: lockRow.canadaProfitsCents ?? 0,
			reimbursementsInput: lockRow.reimbursementsInputCents ?? 0,
			fixedExpenses: agg.fixedExpensesSum,
		});

		const totals = {
			totalSales: agg.totalSales,
			reimbursements: computed.reimbursements,
			totalIncome: computed.totalIncome,
			operatingExpense: computed.operatingExpense,
			fixedExpenses: agg.fixedExpensesSum,
			totalCost: agg.totalCost,
			netProfit: computed.netProfit,
			netProfitPercent: computed.netProfitPercent,
		};

		const netProfitPercentHundredths =
			totals.netProfitPercent === null
				? null
				: BigInt(Math.round(totals.netProfitPercent * 100));
		if (netProfitPercentHundredths !== null) {
			toSafeInt(netProfitPercentHundredths);
		}

		const [updated] = await tx.$queryRaw<LockedReportRow[]>(
			Prisma.sql`
				UPDATE "report"
				SET
					"status" = 'DONE'::"ReportStatus",
					"totalSalesCents" = ${BigInt(totals.totalSales)},
					"reimbursementsCents" = ${BigInt(totals.reimbursements)},
					"totalIncomeCents" = ${BigInt(totals.totalIncome)},
					"operatingExpenseCents" = ${BigInt(totals.operatingExpense)},
					"fixedExpensesCents" = ${BigInt(totals.fixedExpenses)},
					"totalCostCents" = ${BigInt(totals.totalCost)},
					"netProfitCents" = ${BigInt(totals.netProfit)},
					"netProfitPercentHundredths" = ${netProfitPercentHundredths},
					"doneAt" = now(),
					"updatedAt" = now()
				WHERE "id" = ${lockRow.reportId}::uuid
					AND "workspaceId" = ${access.workspaceId}::uuid
				RETURNING
					"id",
					"workspaceId",
					"name",
					"salesChannel",
					"dateFrom",
					"dateTo",
					"status",
					"canadaProfitsCents",
					"reimbursementsInputCents",
					"totalSalesCents",
					"reimbursementsCents",
					"totalIncomeCents",
					"operatingExpenseCents",
					"fixedExpensesCents",
					"totalCostCents",
					"netProfitCents",
					"netProfitPercentHundredths",
					"doneAt",
					"createdById",
					"createdAt",
					"updatedAt"
			`,
		);

		if (!updated) {
			throw new AppError(404, "Report not found");
		}

		return toReportDto({
			...updated,
			imports: [latestImport],
		});
	});
}

export async function deleteReport(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<void> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	await db.$transaction(async (tx) => {
		const report = await lockReportTx(tx, {
			workspaceId: workspace.id,
			reportId: params.reportId,
			lockMode: "FOR UPDATE",
		});

		const latestImport = await getLatestImportStatusTx(tx, report.id);
		if (
			latestImport &&
			(latestImport.status === "UPLOADING" ||
				latestImport.status === "FINALIZING")
		) {
			throw new AppError(
				409,
				"Cannot delete a report while an import is in progress",
				"CONFLICT",
			);
		}

		await tx.$executeRaw(
			Prisma.sql`
				DELETE FROM "report"
				WHERE "id" = ${report.id}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
			`,
		);
	});
}

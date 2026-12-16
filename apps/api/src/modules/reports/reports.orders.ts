import {
	calculateLineTotals,
	calculateReportVariantUnitCost,
	type Paginated,
	type ReportOrderLineDto,
	type ReportOrdersQuery,
	type ReportOrdersSummaryDto,
	type ReportStatus,
	type ReportStatusBreakdownItemDto,
	type SalesChannel,
} from "@workspace/shared";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	escapeLikePattern,
	resolveWorkspaceCatalogAccess,
} from "../catalog/catalog-lookup";

function parseIsoDateUtc(raw: string): Date {
	const [y, m, d] = raw.split("-").map(Number);
	return new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
}

function formatDateOnly(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function toSafeInt(value: bigint | number | string | null | undefined): number {
	if (value === null || value === undefined) return 0;
	if (typeof value === "string") {
		const big = BigInt(value);
		if (
			big < BigInt(Number.MIN_SAFE_INTEGER) ||
			big > BigInt(Number.MAX_SAFE_INTEGER)
		) {
			throw new RangeError("Report aggregate exceeds safe integer range");
		}
		return Number(big);
	}
	if (typeof value === "bigint") {
		if (
			value < BigInt(Number.MIN_SAFE_INTEGER) ||
			value > BigInt(Number.MAX_SAFE_INTEGER)
		) {
			throw new RangeError("Report aggregate exceeds safe integer range");
		}
		return Number(value);
	}
	if (!Number.isSafeInteger(value)) {
		throw new RangeError("Report aggregate exceeds safe integer range");
	}
	return value;
}

function buildOrderBySql(
	sortBy: ReportOrdersQuery["sortBy"],
	sortDir: ReportOrdersQuery["sortDir"],
	alias: "r" | "p" = "r",
): Prisma.Sql {
	const dir = sortDir === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
	const col = (name: string) => Prisma.raw(`${alias}."${name}"`);
	switch (sortBy) {
		case "orderId":
			return Prisma.sql`${col("orderId")} ${dir}, ${col("id")} ${dir}`;
		case "status":
			return Prisma.sql`${col("statusKey")} ${dir}, ${col("id")} ${dir}`;
		case "productName":
			return Prisma.sql`${col("productName")} ${dir}, ${col("id")} ${dir}`;
		default:
			return Prisma.sql`${col("orderDate")} ${dir}, ${col("id")} ${dir}`;
	}
}

interface RawOrderRow {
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
	lineSalesCents: bigint;
	snapshotSalesPriceCents: number | null;
	cogs: number | null;
	prepAndLabel: number | null;
	channelInbound: number | null;
	shippingCost: number | null;
	inboundWarehouse: number | null;
	otherCosts: number | null;
}

export async function listReportOrders(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		query: ReportOrdersQuery;
	},
): Promise<Paginated<ReportOrderLineDto>> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const report = await db.report.findFirst({
		where: { id: params.reportId, workspaceId: workspace.id },
		select: { id: true, salesChannel: true },
	});
	if (!report) {
		throw new AppError(404, "Report not found");
	}

	const {
		page,
		pageSize,
		search,
		status,
		orderDateFrom,
		orderDateTo,
		sortBy,
		sortDir,
	} = params.query;

	const conditions: Prisma.Sql[] = [
		Prisma.sql`r."reportId" = ${params.reportId}::uuid`,
		Prisma.sql`r."workspaceId" = ${workspace.id}::uuid`,
	];

	if (search) {
		const pattern = `%${escapeLikePattern(search)}%`;
		conditions.push(
			Prisma.sql`(r."orderId" ILIKE ${pattern} ESCAPE '\\' OR r."sku" ILIKE ${pattern} ESCAPE '\\' OR r."productName" ILIKE ${pattern} ESCAPE '\\')`,
		);
	}

	if (status && status.length > 0) {
		conditions.push(Prisma.sql`r."statusKey" = ANY(${status}::text[])`);
	}

	if (orderDateFrom && orderDateTo) {
		conditions.push(
			Prisma.sql`r."orderDate" >= ${parseIsoDateUtc(orderDateFrom)}::date AND r."orderDate" <= ${parseIsoDateUtc(orderDateTo)}::date`,
		);
	}

	const whereSql = Prisma.join(conditions, " AND ");
	const innerOrderBySql = buildOrderBySql(sortBy, sortDir, "r");
	const outerOrderBySql = buildOrderBySql(sortBy, sortDir, "p");
	const offset = (page - 1) * pageSize;

	const [rows, countRows] = await Promise.all([
		db.$queryRaw<RawOrderRow[]>(
			Prisma.sql`
				WITH paged AS (
					SELECT
						r."id",
						r."orderId",
						r."orderDate",
						r."status",
						r."statusKey",
						r."productName",
						r."sku",
						r."variantId",
						r."quantity",
						r."priceCents",
						r."discountCents",
						CASE WHEN r."salesChannel" = 'WALMART' THEN r."incentiveCents" ELSE 0 END AS "incentiveCents",
						(((r."priceCents"::bigint + CASE WHEN r."salesChannel" = 'WALMART' THEN r."incentiveCents"::bigint ELSE 0::bigint END) * r."quantity"::bigint - r."discountCents"::bigint)
							* CASE WHEN r."statusKey" IN ('cancelled', 'canceled') THEN -1::bigint ELSE 1::bigint END) AS "lineSalesCents"
					FROM "report_order_line" r
					WHERE ${whereSql}
					ORDER BY ${innerOrderBySql}
					LIMIT ${pageSize} OFFSET ${offset}
				)
				SELECT
					p."id",
					p."orderId",
					p."orderDate",
					p."status",
					p."productName",
					v."name" AS "variantName",
					p."sku",
					p."quantity",
					p."priceCents",
					p."discountCents",
					p."incentiveCents",
					p."lineSalesCents",
					rvc."salesPriceCents" AS "snapshotSalesPriceCents",
					rvc."cogs",
					rvc."prepAndLabel",
					rvc."channelInbound",
					rvc."shippingCost",
					rvc."inboundWarehouse",
					rvc."otherCosts"
				FROM paged p
				LEFT JOIN "variant" v ON v."id" = p."variantId"
				LEFT JOIN "report_variant_cost" rvc
					ON rvc."reportId" = ${params.reportId}::uuid
					AND rvc."variantId" = p."variantId"
				ORDER BY ${outerOrderBySql}
			`,
		),
		db.$queryRaw<Array<{ total: number }>>(
			Prisma.sql`
				SELECT COUNT(*)::int AS "total"
				FROM "report_order_line" r
				WHERE ${whereSql}
			`,
		),
	]);

	const channel: SalesChannel = report.salesChannel;

	return {
		items: rows.map((row) => {
			const effectiveIncentiveCents =
				channel === "WALMART" ? row.incentiveCents : 0;
			const sellingPriceCents = row.priceCents + effectiveIncentiveCents;
			if (row.snapshotSalesPriceCents === null) {
				return {
					id: row.id,
					orderId: row.orderId,
					orderDate: formatDateOnly(row.orderDate),
					status: row.status,
					productName: row.productName,
					variantName: row.variantName ?? null,
					sku: row.sku,
					quantity: row.quantity,
					priceCents: row.priceCents,
					sellingPriceCents,
					discountCents: row.discountCents,
					incentiveCents: effectiveIncentiveCents,
					lineSalesCents: toSafeInt(row.lineSalesCents),
					unitTotalCostCents: 0,
					lineCostCents: 0,
					cogsMissing: true,
				};
			}

			const cogs = row.cogs ?? 0;
			const { totalCost: unitTotalCostCents } = calculateReportVariantUnitCost({
				channel,
				salesPriceCents: row.snapshotSalesPriceCents,
				costs: {
					cogs,
					prepAndLabel: row.prepAndLabel ?? 0,
					channelInbound: row.channelInbound ?? 0,
					shippingCost: row.shippingCost ?? 0,
					inboundWarehouse: row.inboundWarehouse ?? 0,
					otherCosts: row.otherCosts ?? 0,
				},
			});
			const { cost: lineCostCents } = calculateLineTotals({
				status: row.status,
				salesChannel: channel,
				priceCents: row.priceCents,
				quantity: row.quantity,
				discountCents: row.discountCents,
				incentiveCents: effectiveIncentiveCents,
				unitTotalCostCents,
			});

			return {
				id: row.id,
				orderId: row.orderId,
				orderDate: formatDateOnly(row.orderDate),
				status: row.status,
				productName: row.productName,
				variantName: row.variantName ?? null,
				sku: row.sku,
				quantity: row.quantity,
				priceCents: row.priceCents,
				sellingPriceCents,
				discountCents: row.discountCents,
				incentiveCents: effectiveIncentiveCents,
				lineSalesCents: toSafeInt(row.lineSalesCents),
				unitTotalCostCents,
				lineCostCents,
				cogsMissing: cogs === 0,
			};
		}),
		page,
		pageSize,
		total: countRows[0]?.total ?? 0,
	};
}

interface RawAggRow {
	totalLines: number;
	totalUnits: string;
	totalSales: string;
	cancelledLines: number;
	cancelledSales: string;
}

export async function getReportOrdersSummary(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<ReportOrdersSummaryDto> {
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

	const [aggRows, distinctOrderRows, statusRows, variantCostRows] =
		await Promise.all([
			db.$queryRaw<RawAggRow[]>(
				Prisma.sql`
					SELECT
						COUNT(*)::int AS "totalLines",
						COALESCE(SUM(
							CASE WHEN r."statusKey" IN ('cancelled', 'canceled')
								THEN -r."quantity"::numeric
								ELSE r."quantity"::numeric
							END
						), 0)::numeric(38, 0)::text AS "totalUnits",
						COALESCE(SUM(
							((r."priceCents"::numeric + CASE WHEN r."salesChannel" = 'WALMART' THEN r."incentiveCents"::numeric ELSE 0::numeric END) * r."quantity"::numeric - r."discountCents"::numeric)
							* CASE WHEN r."statusKey" IN ('cancelled', 'canceled') THEN -1::numeric ELSE 1::numeric END
						), 0)::numeric(38, 0)::text AS "totalSales",
						COUNT(*) FILTER (WHERE r."statusKey" IN ('cancelled', 'canceled'))::int AS "cancelledLines",
						COALESCE(SUM(
							-((r."priceCents"::numeric + CASE WHEN r."salesChannel" = 'WALMART' THEN r."incentiveCents"::numeric ELSE 0::numeric END) * r."quantity"::numeric - r."discountCents"::numeric)
						) FILTER (WHERE r."statusKey" IN ('cancelled', 'canceled')), 0)::numeric(38, 0)::text AS "cancelledSales"
					FROM "report_order_line" r
					WHERE r."reportId" = ${params.reportId}::uuid
						AND r."workspaceId" = ${workspace.id}::uuid
				`,
			),
			db.$queryRaw<Array<{ totalOrders: number }>>(
				Prisma.sql`
					SELECT COUNT(*)::int AS "totalOrders"
					FROM (
						SELECT 1
						FROM "report_order_line" r
						WHERE r."reportId" = ${params.reportId}::uuid
							AND r."workspaceId" = ${workspace.id}::uuid
						GROUP BY r."orderId"
					) distinct_orders
				`,
			),
			db.$queryRaw<ReportStatusBreakdownItemDto[]>(
				Prisma.sql`
					SELECT
						MIN(r."status") AS "status",
						r."statusKey",
						COUNT(*)::int AS "lineCount"
					FROM "report_order_line" r
					WHERE r."reportId" = ${params.reportId}::uuid
						AND r."workspaceId" = ${workspace.id}::uuid
					GROUP BY r."statusKey"
					ORDER BY COUNT(*) DESC, r."statusKey" ASC
					LIMIT 50
				`,
			),
			db.$queryRaw<Array<{ uniqueSkus: number; missingCostVariants: number }>>(
				Prisma.sql`
					SELECT
						COUNT(*)::int AS "uniqueSkus",
						COUNT(*) FILTER (WHERE rvc."cogs" = 0)::int AS "missingCostVariants"
					FROM "report_variant_cost" rvc
					WHERE rvc."reportId" = ${params.reportId}::uuid
						AND rvc."workspaceId" = ${workspace.id}::uuid
						AND EXISTS (
							SELECT 1
							FROM "report_order_line" r
							WHERE r."reportId" = rvc."reportId"
								AND r."variantId" = rvc."variantId"
						)
				`,
			),
		]);

	const agg = aggRows[0];
	const distinctOrder = distinctOrderRows[0];
	const vc = variantCostRows[0];

	return {
		totalLines: agg?.totalLines ?? 0,
		totalOrders: distinctOrder?.totalOrders ?? 0,
		totalUnits: toSafeInt(agg?.totalUnits ?? 0n),
		totalSales: toSafeInt(agg?.totalSales ?? 0n),
		cancelledLines: agg?.cancelledLines ?? 0,
		cancelledSales: toSafeInt(agg?.cancelledSales ?? 0n),
		uniqueSkus: vc?.uniqueSkus ?? 0,
		missingCostVariants: vc?.missingCostVariants ?? 0,
		statusBreakdown: statusRows,
	};
}

export async function deleteReportOrderLine(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		lineId: string;
	},
): Promise<void> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	await db.$transaction(async (tx) => {
		const [report] = await tx.$queryRaw<
			Array<{ id: string; status: ReportStatus }>
		>(
			Prisma.sql`
				SELECT "id", "status"
				FROM "report"
				WHERE "id" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				FOR SHARE
			`,
		);

		if (!report) {
			throw new AppError(404, "Report not found");
		}
		if (report.status !== "DRAFT") {
			throw new AppError(
				409,
				"Order lines can only be deleted from DRAFT reports",
				"CONFLICT",
			);
		}

		const [latestImport] = await tx.$queryRaw<Array<{ status: string }>>(
			Prisma.sql`
				SELECT "status"::text AS "status"
				FROM "report_import"
				WHERE "reportId" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				ORDER BY "startedAt" DESC, "id" DESC
				LIMIT 1
			`,
		);
		if (latestImport?.status !== "COMPLETED") {
			throw new AppError(
				409,
				"Order lines can only be deleted after the latest import completes",
				"CONFLICT",
			);
		}

		const deletedRows = await tx.$queryRaw<Array<{ variantId: string }>>(
			Prisma.sql`
				DELETE FROM "report_order_line"
				WHERE "id" = ${params.lineId}::uuid
					AND "reportId" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				RETURNING "variantId"
			`,
		);

		const deleted = deletedRows[0];
		if (!deleted) {
			throw new AppError(404, "Order line not found");
		}

		await tx.$executeRaw(
			Prisma.sql`
				DELETE FROM "report_variant_cost" rvc
				WHERE rvc."reportId" = ${params.reportId}::uuid
					AND rvc."variantId" = ${deleted.variantId}::uuid
					AND NOT EXISTS (
						SELECT 1
						FROM "report_order_line" r
						WHERE r."reportId" = rvc."reportId"
							AND r."variantId" = rvc."variantId"
					)
			`,
		);
	});
}

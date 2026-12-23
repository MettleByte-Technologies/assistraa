import {
	calculateReportVariantUnitCost,
	type Paginated,
	type PatchReportVariantCostInput,
	type ReportCostsQuery,
	type ReportCostsSummaryDto,
	type ReportStatus,
	type ReportVariantCostDto,
	type SalesChannel,
} from "@workspace/shared";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	escapeLikePattern,
	resolveWorkspaceCatalogAccess,
} from "../catalog/catalog-lookup";

const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export function toSafeInt(
	value: bigint | number | string | null | undefined,
): number {
	if (value === null || value === undefined) return 0;
	if (typeof value === "string") {
		const big = BigInt(value);
		if (big < MIN_SAFE_BIGINT || big > MAX_SAFE_BIGINT) {
			throw new RangeError("Report cost aggregate exceeds safe integer range");
		}
		return Number(big);
	}
	if (typeof value === "bigint") {
		if (value < MIN_SAFE_BIGINT || value > MAX_SAFE_BIGINT) {
			throw new RangeError("Report cost aggregate exceeds safe integer range");
		}
		return Number(value);
	}
	if (!Number.isSafeInteger(value)) {
		throw new RangeError("Report cost aggregate exceeds safe integer range");
	}
	return value;
}

interface RawCostRow {
	variantId: string;
	productName: string;
	variantName: string | null;
	sku: string;
	units: bigint;
	salesPriceCents: number;
	cogs: number;
	prepAndLabel: number;
	channelInbound: number;
	shippingCost: number;
	inboundWarehouse: number;
	otherCosts: number;
}

function toCostDto(
	row: RawCostRow,
	channel: SalesChannel,
): ReportVariantCostDto {
	const { sellerFee, totalCost } = calculateReportVariantUnitCost({
		channel,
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

	return {
		variantId: row.variantId,
		productName: row.productName,
		variantName: row.variantName ?? null,
		sku: row.sku,
		units: toSafeInt(row.units),
		salesPriceCents: row.salesPriceCents,
		cogs: row.cogs,
		prepAndLabel: row.prepAndLabel,
		channelInbound: row.channelInbound,
		shippingCost: row.shippingCost,
		inboundWarehouse: row.inboundWarehouse,
		otherCosts: row.otherCosts,
		sellerFeeCents: sellerFee,
		unitTotalCostCents: totalCost,
		cogsMissing: row.cogs === 0,
	};
}

export async function listReportCosts(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		query: ReportCostsQuery;
	},
): Promise<Paginated<ReportVariantCostDto>> {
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

	const { page, pageSize, search, missingOnly, sortBy, sortDir } = params.query;
	const dir = sortDir === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
	const offset = (page - 1) * pageSize;

	const conditions: Prisma.Sql[] = [
		Prisma.sql`rvc."reportId" = ${params.reportId}::uuid`,
		Prisma.sql`rvc."workspaceId" = ${workspace.id}::uuid`,
		Prisma.sql`EXISTS (
			SELECT 1
			FROM "report_order_line" r
			WHERE r."reportId" = rvc."reportId"
				AND r."variantId" = rvc."variantId"
		)`,
	];

	if (missingOnly) {
		conditions.push(Prisma.sql`rvc."cogs" = 0`);
	}

	if (search) {
		const pattern = `%${escapeLikePattern(search)}%`;
		conditions.push(
			Prisma.sql`(p."name" ILIKE ${pattern} ESCAPE '\\' OR COALESCE(v."name", '') ILIKE ${pattern} ESCAPE '\\' OR v."sku" ILIKE ${pattern} ESCAPE '\\')`,
		);
	}

	const whereSql = Prisma.join(conditions, " AND ");

	const rowsPromise =
		sortBy === "units"
			? db.$queryRaw<RawCostRow[]>(
					Prisma.sql`
						SELECT
							rvc."variantId",
							p."name" AS "productName",
							v."name" AS "variantName",
							v."sku",
							COALESCE(u."units", 0)::bigint AS "units",
							rvc."salesPriceCents",
							rvc."cogs",
							rvc."prepAndLabel",
							rvc."channelInbound",
							rvc."shippingCost",
							rvc."inboundWarehouse",
							rvc."otherCosts"
						FROM "report_variant_cost" rvc
						JOIN "variant" v ON v."id" = rvc."variantId"
						JOIN "product" p ON p."id" = v."productId"
						LEFT JOIN (
							SELECT
								r."variantId",
								COALESCE(SUM(
									CASE WHEN r."statusKey" IN ('cancelled', 'canceled')
										THEN -r."quantity"::bigint
										ELSE r."quantity"::bigint
									END
								), 0)::bigint AS "units"
							FROM "report_order_line" r
							WHERE r."reportId" = ${params.reportId}::uuid
								AND r."workspaceId" = ${workspace.id}::uuid
							GROUP BY r."variantId"
						) u ON u."variantId" = rvc."variantId"
						WHERE ${whereSql}
						ORDER BY COALESCE(u."units", 0) ${dir}, rvc."variantId" ${dir}
						LIMIT ${pageSize} OFFSET ${offset}
					`,
				)
			: db.$queryRaw<RawCostRow[]>(
					Prisma.sql`
						WITH paged AS (
							SELECT
								rvc."variantId",
								p."name" AS "productName",
								v."name" AS "variantName",
								v."sku",
								rvc."salesPriceCents",
								rvc."cogs",
								rvc."prepAndLabel",
								rvc."channelInbound",
								rvc."shippingCost",
								rvc."inboundWarehouse",
								rvc."otherCosts"
							FROM "report_variant_cost" rvc
							JOIN "variant" v ON v."id" = rvc."variantId"
							JOIN "product" p ON p."id" = v."productId"
							WHERE ${whereSql}
							ORDER BY ${sortBy === "sku" ? Prisma.sql`v."sku"` : Prisma.sql`p."name"`} ${dir}, rvc."variantId" ${dir}
							LIMIT ${pageSize} OFFSET ${offset}
						)
						SELECT
							pg."variantId",
							pg."productName",
							pg."variantName",
							pg."sku",
							COALESCE((
								SELECT SUM(
									CASE WHEN r."statusKey" IN ('cancelled', 'canceled')
										THEN -r."quantity"::bigint
										ELSE r."quantity"::bigint
									END
								)
								FROM "report_order_line" r
								WHERE r."reportId" = ${params.reportId}::uuid
									AND r."variantId" = pg."variantId"
							), 0)::bigint AS "units",
							pg."salesPriceCents",
							pg."cogs",
							pg."prepAndLabel",
							pg."channelInbound",
							pg."shippingCost",
							pg."inboundWarehouse",
							pg."otherCosts"
						FROM paged pg
						ORDER BY ${sortBy === "sku" ? Prisma.sql`pg."sku"` : Prisma.sql`pg."productName"`} ${dir}, pg."variantId" ${dir}
					`,
				);

	const countPromise = db.$queryRaw<Array<{ total: number }>>(
		Prisma.sql`
			SELECT COUNT(*)::int AS "total"
			FROM "report_variant_cost" rvc
			JOIN "variant" v ON v."id" = rvc."variantId"
			JOIN "product" p ON p."id" = v."productId"
			WHERE ${whereSql}
		`,
	);

	const [rows, countRows] = await Promise.all([rowsPromise, countPromise]);

	return {
		items: rows.map((row) => toCostDto(row, report.salesChannel)),
		page,
		pageSize,
		total: countRows[0]?.total ?? 0,
	};
}

interface RawSummaryCostRow {
	variantId: string;
	units: string;
	salesPriceCents: number;
	cogs: number;
	prepAndLabel: number;
	channelInbound: number;
	shippingCost: number;
	inboundWarehouse: number;
	otherCosts: number;
}

export async function computeReportCostTotalsTx(
	tx: Prisma.TransactionClient | PrismaClient,
	params: {
		workspaceId: string;
		reportId: string;
		salesChannel: SalesChannel;
	},
): Promise<ReportCostsSummaryDto> {
	const rows = await tx.$queryRaw<RawSummaryCostRow[]>(
		Prisma.sql`
			SELECT
				r."variantId",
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
	);

	let missingCogsVariants = 0;
	let totalCostBig = 0n;

	for (const row of rows) {
		if (row.cogs === 0) {
			missingCogsVariants += 1;
		}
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

	return {
		totalVariants: rows.length,
		missingCogsVariants,
		totalCostCents: toSafeInt(totalCostBig),
	};
}

export async function getReportCostsSummary(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<ReportCostsSummaryDto> {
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

	return computeReportCostTotalsTx(db, {
		workspaceId: workspace.id,
		reportId: params.reportId,
		salesChannel: report.salesChannel,
	});
}

interface PatchCostCteRow {
	reportStatus: ReportStatus | null;
	salesChannel: SalesChannel | null;
	latestImportStatus: string | null;
	hasOrderLine: boolean;
	variantId: string | null;
	productName: string | null;
	variantName: string | null;
	sku: string | null;
	units: bigint | null;
	salesPriceCents: number | null;
	cogs: number | null;
	prepAndLabel: number | null;
	channelInbound: number | null;
	shippingCost: number | null;
	inboundWarehouse: number | null;
	otherCosts: number | null;
}

export async function patchReportVariantCost(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		variantId: string;
		input: PatchReportVariantCostInput;
	},
): Promise<ReportVariantCostDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const assignments: Prisma.Sql[] = [];
	if (params.input.cogs !== undefined) {
		assignments.push(Prisma.sql`"cogs" = ${params.input.cogs}`);
	}
	if (params.input.prepAndLabel !== undefined) {
		assignments.push(Prisma.sql`"prepAndLabel" = ${params.input.prepAndLabel}`);
	}
	if (params.input.channelInbound !== undefined) {
		assignments.push(
			Prisma.sql`"channelInbound" = ${params.input.channelInbound}`,
		);
	}
	if (params.input.shippingCost !== undefined) {
		assignments.push(Prisma.sql`"shippingCost" = ${params.input.shippingCost}`);
	}
	if (params.input.inboundWarehouse !== undefined) {
		assignments.push(
			Prisma.sql`"inboundWarehouse" = ${params.input.inboundWarehouse}`,
		);
	}
	if (params.input.otherCosts !== undefined) {
		assignments.push(Prisma.sql`"otherCosts" = ${params.input.otherCosts}`);
	}

	const setSql = Prisma.join(assignments, ", ");
	const rows = await db.$queryRaw<PatchCostCteRow[]>(
		Prisma.sql`
			WITH locked_report AS (
				SELECT "id", "status", "salesChannel"
				FROM "report"
				WHERE "id" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				FOR SHARE
			),
			latest_import AS (
				SELECT li."status"::text AS "status"
				FROM "report_import" li
				JOIN locked_report r ON r."id" = li."reportId"
				WHERE li."workspaceId" = ${workspace.id}::uuid
				ORDER BY li."startedAt" DESC, li."id" DESC
				LIMIT 1
			),
			line_exists AS (
				SELECT 1 AS "present"
				FROM "report_order_line" rol
				JOIN locked_report r ON r."id" = rol."reportId"
				WHERE rol."workspaceId" = ${workspace.id}::uuid
					AND rol."variantId" = ${params.variantId}::uuid
				LIMIT 1
			),
			updated AS (
				UPDATE "report_variant_cost" rvc
				SET ${setSql}
				FROM locked_report r, latest_import li, line_exists le
				WHERE rvc."reportId" = r."id"
					AND rvc."workspaceId" = ${workspace.id}::uuid
					AND rvc."variantId" = ${params.variantId}::uuid
					AND r."status" = 'DRAFT'::"ReportStatus"
					AND li."status" = 'COMPLETED'
					AND le."present" = 1
				RETURNING
					rvc."variantId",
					rvc."salesPriceCents",
					rvc."cogs",
					rvc."prepAndLabel",
					rvc."channelInbound",
					rvc."shippingCost",
					rvc."inboundWarehouse",
					rvc."otherCosts"
			)
			SELECT
				(SELECT r."status"::text FROM locked_report r) AS "reportStatus",
				(SELECT r."salesChannel"::text FROM locked_report r) AS "salesChannel",
				(SELECT li."status" FROM latest_import li) AS "latestImportStatus",
				EXISTS (SELECT 1 FROM line_exists) AS "hasOrderLine",
				u."variantId",
				p."name" AS "productName",
				v."name" AS "variantName",
				v."sku",
				COALESCE((
					SELECT SUM(
						CASE WHEN r."statusKey" IN ('cancelled', 'canceled')
							THEN -r."quantity"::bigint
							ELSE r."quantity"::bigint
						END
					)
					FROM "report_order_line" r
					WHERE r."reportId" = ${params.reportId}::uuid
						AND r."variantId" = u."variantId"
				), 0)::bigint AS "units",
				u."salesPriceCents",
				u."cogs",
				u."prepAndLabel",
				u."channelInbound",
				u."shippingCost",
				u."inboundWarehouse",
				u."otherCosts"
			FROM (SELECT 1) AS _probe
			LEFT JOIN updated u ON true
			LEFT JOIN "variant" v ON v."id" = u."variantId"
			LEFT JOIN "product" p ON p."id" = v."productId"
		`,
	);

	const row = rows[0];
	if (!row?.reportStatus || !row.salesChannel) {
		throw new AppError(404, "Report not found");
	}
	if (row.reportStatus !== "DRAFT") {
		throw new AppError(
			409,
			"Variant costs can only be edited on DRAFT reports",
			"CONFLICT",
		);
	}
	if (row.latestImportStatus !== "COMPLETED") {
		throw new AppError(
			409,
			"Variant costs can only be edited after the latest import completes",
			"CONFLICT",
		);
	}
	if (
		!row.hasOrderLine ||
		!row.variantId ||
		!row.productName ||
		!row.sku ||
		row.salesPriceCents === null ||
		row.cogs === null ||
		row.prepAndLabel === null ||
		row.channelInbound === null ||
		row.shippingCost === null ||
		row.inboundWarehouse === null ||
		row.otherCosts === null
	) {
		throw new AppError(404, "Variant cost not found in this report");
	}

	return toCostDto(
		{
			variantId: row.variantId,
			productName: row.productName,
			variantName: row.variantName,
			sku: row.sku,
			units: row.units ?? 0n,
			salesPriceCents: row.salesPriceCents,
			cogs: row.cogs,
			prepAndLabel: row.prepAndLabel,
			channelInbound: row.channelInbound,
			shippingCost: row.shippingCost,
			inboundWarehouse: row.inboundWarehouse,
			otherCosts: row.otherCosts,
		},
		row.salesChannel,
	);
}

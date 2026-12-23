import type { ReportImportDto, ReportImportStatus } from "@workspace/shared";
import { env } from "../../config/env";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import { logger } from "../../lib/logger";
import { generateUuidV7 } from "../../lib/uuid";
import { resolveWorkspaceCatalogAccess } from "../catalog/catalog-lookup";
import {
	type ReportImportRowRecord,
	toReportImportDto,
} from "./reports.service";

export const REPORT_FINALIZE_TX_TIMEOUT_MS = env.REPORT_FINALIZE_TX_TIMEOUT_MS;
export const REPORT_FINALIZE_LOCK_WAIT_MS = 60_000;
export const REPORT_FINALIZE_LOCK_POLL_MS = 250;
export const REPORT_FINALIZE_JOB_EXPIRE_SECONDS = Math.max(
	600,
	Math.ceil(
		(REPORT_FINALIZE_TX_TIMEOUT_MS + REPORT_FINALIZE_LOCK_WAIT_MS) / 1000,
	) + 120,
);

/**
 * SQL expression matching TypeScript normalizeProductName
 * (trimmed, Unicode/ASCII whitespace collapsed, lowercase).
 */
export function sqlNormalizeProductName(columnSql: string): string {
	return `btrim(regexp_replace(lower(${columnSql}), '[\\s' || chr(160) || ']+', ' ', 'g'))`;
}

/**
 * SQL expression matching TypeScript normalizeFulfillment
 * (trimmed, Unicode/ASCII whitespace collapsed, lowercase exact match).
 */
export function sqlNormalizeFulfillment(columnSql: string): string {
	return `CASE btrim(regexp_replace(lower(COALESCE(${columnSql}, '')), '[\\s' || chr(160) || ']+', ' ', 'g'))
		WHEN 'fba' THEN 'FBA'
		WHEN 'fbm' THEN 'FBM'
		WHEN 'wfs' THEN 'WFS'
		WHEN 'dropship' THEN 'DROPSHIP'
		WHEN 'drop ship' THEN 'DROPSHIP'
		WHEN 'drop-ship' THEN 'DROPSHIP'
		WHEN 'drop_ship' THEN 'DROPSHIP'
		ELSE NULL
	END`;
}

export type FinalizeJobEnqueuer = (importId: string) => Promise<void>;

export async function enqueueReportImportFinalize(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		importId: string;
		enqueueJob: FinalizeJobEnqueuer;
	},
): Promise<ReportImportDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const queued = await db.$transaction(async (tx) => {
		const [existing] = await tx.$queryRaw<
			Array<{ id: string; status: ReportImportStatus }>
		>(
			Prisma.sql`
				SELECT "id", "status"
				FROM "report_import"
				WHERE "id" = ${params.importId}::uuid
					AND "reportId" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				FOR UPDATE
			`,
		);

		if (!existing) {
			throw new AppError(404, "Report import not found");
		}

		if (existing.status === "FAILED") {
			const [hasStaging] = await tx.$queryRaw<Array<{ exists: boolean }>>(
				Prisma.sql`
					SELECT EXISTS (
						SELECT 1 FROM "report_import_row" WHERE "importId" = ${existing.id}::uuid
					) AS "exists"
				`,
			);
			if (!hasStaging?.exists) {
				throw new AppError(
					409,
					"Failed import has no staging rows left to retry",
					"CONFLICT",
				);
			}
		} else if (existing.status !== "READY") {
			throw new AppError(
				409,
				`Import cannot be finalized in ${existing.status} state`,
				"CONFLICT",
			);
		}

		const [blankCheck] = await tx.$queryRaw<Array<{ hasBlank: boolean }>>(
			Prisma.sql`
				SELECT EXISTS (
					SELECT 1 FROM "report_import_row"
					WHERE "importId" = ${existing.id}::uuid
						AND "rowState" = 'OK'::"ReportImportRowState"
						AND "skuKey" IS NULL
				) AS "hasBlank"
			`,
		);
		if (blankCheck?.hasBlank) {
			throw new AppError(
				409,
				"Import still has rows with blank SKU",
				"CONFLICT",
			);
		}

		const [row] = await tx.$queryRaw<ReportImportRowRecord[]>(
			Prisma.sql`
				UPDATE "report_import"
				SET
					"status" = 'FINALIZING'::"ReportImportStatus",
					"phase" = 'QUEUED',
					"failureCode" = NULL,
					"failureMessage" = NULL,
					"finishedAt" = NULL,
					"updatedAt" = now()
				WHERE "id" = ${existing.id}::uuid
				RETURNING
					"id", "reportId", "workspaceId", "status", "phase",
					"totalRows", "processedRows", "invalidRows",
					"duplicateInFileRows", "duplicateExistingRows", "skippedRows",
					"importedRows", "blankSkuRows", "createdProducts", "createdVariants",
					"fulfillmentFallbackRows", "multiPriceSkus", "statusCounts", "errorSamples", "errorCounts",
					"failureCode", "failureMessage", "startedAt", "finishedAt", "updatedAt"
			`,
		);

		if (!row) {
			throw new AppError(404, "Report import not found");
		}
		return row;
	});

	await params.enqueueJob(queued.id);
	return toReportImportDto(queued);
}

async function setFinalizePhase(
	db: PrismaClient,
	importId: string,
	phase: string,
	onPhaseChange?: (phase: string) => void | Promise<void>,
): Promise<void> {
	await db.$executeRaw(
		Prisma.sql`
			UPDATE "report_import"
			SET "phase" = ${phase}, "updatedAt" = now()
			WHERE "id" = ${importId}::uuid
				AND "status" = 'FINALIZING'::"ReportImportStatus"
		`,
	);
	if (onPhaseChange) {
		await onPhaseChange(phase);
	}
}

class LockBusyError extends Error {
	constructor() {
		super("Workspace finalize lock busy");
	}
}

export async function finalizeReportImport(
	db: PrismaClient,
	params: {
		importId: string;
		lockWaitMs?: number;
		lockPollMs?: number;
		txTimeoutMs?: number;
		onPhaseChange?: (phase: string) => void | Promise<void>;
	},
): Promise<ReportImportDto | null> {
	const lockWaitMs = params.lockWaitMs ?? REPORT_FINALIZE_LOCK_WAIT_MS;
	const lockPollMs = params.lockPollMs ?? REPORT_FINALIZE_LOCK_POLL_MS;
	const txTimeoutMs = params.txTimeoutMs ?? REPORT_FINALIZE_TX_TIMEOUT_MS;

	const meta = await db.reportImport.findUnique({
		where: { id: params.importId },
		select: {
			id: true,
			reportId: true,
			workspaceId: true,
			createdById: true,
			status: true,
			report: { select: { salesChannel: true } },
		},
	});

	if (meta?.status !== "FINALIZING") {
		return null;
	}

	const deadline = Date.now() + lockWaitMs;
	let reportedLockWait = false;

	while (true) {
		try {
			const completed = await db.$transaction(
				async (tx) => {
					const [lockRow] = await tx.$queryRaw<Array<{ locked: boolean }>>(
						Prisma.sql`
							SELECT pg_try_advisory_xact_lock(
								hashtext('report_finalize'),
								hashtext(${meta.workspaceId})
							) AS "locked"
						`,
					);
					if (!lockRow?.locked) {
						throw new LockBusyError();
					}

					await tx.$executeRawUnsafe(
						`SET LOCAL statement_timeout = ${txTimeoutMs}`,
					);

					const [blankCheck] = await tx.$queryRaw<Array<{ hasBlank: boolean }>>(
						Prisma.sql`
							SELECT EXISTS (
								SELECT 1 FROM "report_import_row"
								WHERE "importId" = ${meta.id}::uuid
									AND "rowState" = 'OK'::"ReportImportRowState"
									AND "skuKey" IS NULL
							) AS "hasBlank"
						`,
					);
					if (blankCheck?.hasBlank) {
						throw new AppError(
							409,
							"Import still has rows with blank SKU",
							"CONFLICT",
						);
					}

					const phaseDurationsMs: Record<string, number> = {};
					let phaseStartedAt = performance.now();
					const markPhaseEnd = (name: string) => {
						const nowMs = performance.now();
						phaseDurationsMs[name] = Math.round(nowMs - phaseStartedAt);
						phaseStartedAt = nowMs;
					};

					// Phase 1: Dedupe inside the file
					await setFinalizePhase(db, meta.id, "DEDUPING", params.onPhaseChange);
					const duplicateInFileRows = await tx.$executeRaw(
						Prisma.sql`
							WITH ranked AS (
								SELECT
									"id",
									ROW_NUMBER() OVER (
										PARTITION BY "orderId", "orderDate", "productNameKey", "skuKey", "statusKey"
										ORDER BY "rowNumber" ASC, "id" ASC
									) AS rn
								FROM "report_import_row"
								WHERE "importId" = ${meta.id}::uuid
									AND "rowState" = 'OK'::"ReportImportRowState"
							)
							UPDATE "report_import_row" r
							SET "rowState" = 'DUPLICATE'::"ReportImportRowState"
							FROM ranked
							WHERE r."id" = ranked."id" AND ranked.rn > 1
						`,
					);

					// Build narrow per-SKU summary in one pass over OK staging rows
					await tx.$executeRawUnsafe(`DROP TABLE IF EXISTS "tmp_report_skus"`);
					await tx.$executeRaw(
						Prisma.sql`
							CREATE TEMP TABLE "tmp_report_skus" ON COMMIT DROP AS
							SELECT
								"skuKey",
								COUNT(*)::int AS "rowCount",
								MIN("rowNumber")::int AS "firstRowNumber",
								(MIN("priceCents") <> MAX("priceCents")) AS "isMultiPrice"
							FROM "report_import_row"
							WHERE "importId" = ${meta.id}::uuid
								AND "rowState" = 'OK'::"ReportImportRowState"
							GROUP BY "skuKey"
						`,
					);
					await tx.$executeRawUnsafe(
						`CREATE UNIQUE INDEX "tmp_report_skus_pk" ON "tmp_report_skus" ("skuKey")`,
					);
					await tx.$executeRawUnsafe(`ANALYZE "tmp_report_skus"`);

					const [okStats] = await tx.$queryRaw<
						Array<{ okRows: number; multiPriceSkus: number }>
					>(
						Prisma.sql`
							SELECT
								COALESCE(SUM("rowCount"), 0)::int AS "okRows",
								COALESCE(COUNT(*) FILTER (WHERE "isMultiPrice"), 0)::int AS "multiPriceSkus"
							FROM "tmp_report_skus"
						`,
					);
					const okRowCount = okStats?.okRows ?? 0;
					const multiPriceSkus = okStats?.multiPriceSkus ?? 0;
					markPhaseEnd("DEDUPING");

					// Phase 2: Ensure Unassigned & CSV VariantType lookups
					await setFinalizePhase(
						db,
						meta.id,
						"ENSURING_LOOKUPS",
						params.onPhaseChange,
					);

					await tx.$executeRaw(
						Prisma.sql`
							INSERT INTO "brand" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
							VALUES (${generateUuidV7()}::uuid, ${meta.workspaceId}::uuid, 'Unassigned', 'unassigned', ${meta.createdById}::uuid, now())
							ON CONFLICT ("workspaceId", "nameKey") DO NOTHING
						`,
					);
					const [unassignedBrand] = await tx.$queryRaw<Array<{ id: string }>>(
						Prisma.sql`
							SELECT "id" FROM "brand"
							WHERE "workspaceId" = ${meta.workspaceId}::uuid AND "nameKey" = 'unassigned'
						`,
					);

					await tx.$executeRaw(
						Prisma.sql`
							INSERT INTO "product_category" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
							VALUES (${generateUuidV7()}::uuid, ${meta.workspaceId}::uuid, 'Unassigned', 'unassigned', ${meta.createdById}::uuid, now())
							ON CONFLICT ("workspaceId", "nameKey") DO NOTHING
						`,
					);
					const [unassignedCategory] = await tx.$queryRaw<
						Array<{ id: string }>
					>(
						Prisma.sql`
							SELECT "id" FROM "product_category"
							WHERE "workspaceId" = ${meta.workspaceId}::uuid AND "nameKey" = 'unassigned'
						`,
					);

					await tx.$executeRaw(
						Prisma.sql`
							INSERT INTO "variant_type" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
							VALUES (${generateUuidV7()}::uuid, ${meta.workspaceId}::uuid, 'Unassigned', 'unassigned', ${meta.createdById}::uuid, now())
							ON CONFLICT ("workspaceId", "nameKey") DO NOTHING
						`,
					);

					await tx.$executeRaw(
						Prisma.sql`
							INSERT INTO "variant_type" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
							SELECT
								uuidv7(),
								${meta.workspaceId}::uuid,
								MIN("variantType"),
								lower("variantType"),
								${meta.createdById}::uuid,
								now()
							FROM "report_import_row"
							WHERE "importId" = ${meta.id}::uuid
								AND "rowState" = 'OK'::"ReportImportRowState"
								AND "variantType" IS NOT NULL
							GROUP BY lower("variantType")
							ON CONFLICT ("workspaceId", "nameKey") DO NOTHING
						`,
					);

					const [unassignedVariantType] = await tx.$queryRaw<
						Array<{ id: string }>
					>(
						Prisma.sql`
							SELECT "id" FROM "variant_type"
							WHERE "workspaceId" = ${meta.workspaceId}::uuid AND "nameKey" = 'unassigned'
						`,
					);

					if (
						!unassignedBrand ||
						!unassignedCategory ||
						!unassignedVariantType
					) {
						throw new AppError(
							500,
							"Failed to ensure Unassigned lookups",
							"FINALIZE_FAILED",
						);
					}

					// Phase 3: Match existing active variants by skuKey
					markPhaseEnd("ENSURING_LOOKUPS");
					await setFinalizePhase(
						db,
						meta.id,
						"MATCHING_VARIANTS",
						params.onPhaseChange,
					);

					// Phase 4: Find or create missing products (collapse by effective productKey first)
					markPhaseEnd("MATCHING_VARIANTS");
					await setFinalizePhase(
						db,
						meta.id,
						"CREATING_PRODUCTS",
						params.onPhaseChange,
					);

					await tx.$executeRawUnsafe(
						`DROP TABLE IF EXISTS "tmp_unmatched_skus"`,
					);
					await tx.$executeRaw(
						Prisma.sql`
							CREATE TEMP TABLE "tmp_unmatched_skus" ON COMMIT DROP AS
							WITH unmatched AS MATERIALIZED (
								SELECT s."skuKey", s."rowCount", s."firstRowNumber"
								FROM "tmp_report_skus" s
								WHERE NOT EXISTS (
									SELECT 1 FROM "variant" v
									WHERE v."workspaceId" = ${meta.workspaceId}::uuid
										AND v."deletedAt" IS NULL
										AND v."skuKey" = s."skuKey"
								)
							)
							SELECT DISTINCT ON (r."skuKey")
								r."sku",
								r."skuKey",
								r."productNameKey",
								r."productName",
								r."asin",
								COALESCE(NULLIF(btrim(r."variantName"), ''), r."sku") AS "variantName",
								lower(r."variantType") AS "variantTypeKey",
								r."priceCents",
								r."fulfillmentRaw",
								u."firstRowNumber",
								r."id",
								u."rowCount"
							FROM unmatched u
							JOIN "report_import_row" r
								ON r."importId" = ${meta.id}::uuid
								AND r."rowState" = 'OK'::"ReportImportRowState"
								AND r."skuKey" = u."skuKey"
								AND r."rowNumber" = u."firstRowNumber"
							ORDER BY r."skuKey" ASC, r."id" ASC
						`,
					);
					await tx.$executeRawUnsafe(`ANALYZE "tmp_unmatched_skus"`);

					await tx.$executeRawUnsafe(
						`DROP TABLE IF EXISTS "tmp_ws_product_asin"`,
					);
					await tx.$executeRaw(
						Prisma.sql`
							CREATE TEMP TABLE "tmp_ws_product_asin" ON COMMIT DROP AS
							SELECT DISTINCT ON ("asin")
								"asin",
								"id" AS "productId"
							FROM "product"
							WHERE "workspaceId" = ${meta.workspaceId}::uuid
								AND "deletedAt" IS NULL
								AND "asin" IS NOT NULL
							ORDER BY "asin" ASC, "createdAt" ASC
						`,
					);
					await tx.$executeRawUnsafe(
						`CREATE UNIQUE INDEX "tmp_ws_product_asin_pk" ON "tmp_ws_product_asin" ("asin")`,
					);
					await tx.$executeRawUnsafe(`ANALYZE "tmp_ws_product_asin"`);

					await tx.$executeRawUnsafe(
						`DROP TABLE IF EXISTS "tmp_sku_product_keys"`,
					);
					await tx.$executeRaw(
						Prisma.sql`
							CREATE TEMP TABLE "tmp_sku_product_keys" ON COMMIT DROP AS
							WITH name_asin AS (
								SELECT "productNameKey", MIN("asin") AS "resolvedAsin"
								FROM "tmp_unmatched_skus"
								WHERE "asin" IS NOT NULL
								GROUP BY "productNameKey"
							)
							SELECT
								u."skuKey",
								u."productNameKey",
								u."productName",
								u."fulfillmentRaw",
								u."rowCount",
								u."firstRowNumber",
								u."id",
								COALESCE(u."asin", na."resolvedAsin") AS "effectiveAsin",
								CASE
									WHEN COALESCE(u."asin", na."resolvedAsin") IS NOT NULL
										THEN 'ASIN:' || COALESCE(u."asin", na."resolvedAsin")
									ELSE 'NAME:' || u."productNameKey"
								END AS "productKey"
							FROM "tmp_unmatched_skus" u
							LEFT JOIN name_asin na ON na."productNameKey" = u."productNameKey"
						`,
					);
					await tx.$executeRawUnsafe(
						`CREATE UNIQUE INDEX "tmp_sku_product_keys_pk" ON "tmp_sku_product_keys" ("skuKey")`,
					);
					await tx.$executeRawUnsafe(`ANALYZE "tmp_sku_product_keys"`);

					const [nameCheck] = await tx.$queryRaw<
						Array<{ needsNameMatch: boolean }>
					>(
						Prisma.sql`
							SELECT EXISTS (
								SELECT 1 FROM "tmp_sku_product_keys"
								WHERE "effectiveAsin" IS NULL
							) AS "needsNameMatch"
						`,
					);

					await tx.$executeRawUnsafe(
						`DROP TABLE IF EXISTS "tmp_ws_product_name"`,
					);
					if (nameCheck?.needsNameMatch) {
						await tx.$executeRaw(
							Prisma.sql`
								CREATE TEMP TABLE "tmp_ws_product_name" ON COMMIT DROP AS
								SELECT DISTINCT ON (s."nameKey")
									s."nameKey" AS "productNameKey",
									s."id" AS "productId"
								FROM (
									SELECT
										"id",
										"createdAt",
										${Prisma.raw(sqlNormalizeProductName('"name"'))} AS "nameKey"
									FROM "product"
									WHERE "workspaceId" = ${meta.workspaceId}::uuid
										AND "deletedAt" IS NULL
								) s
								ORDER BY s."nameKey" ASC, s."createdAt" ASC
							`,
						);
						await tx.$executeRawUnsafe(
							`CREATE UNIQUE INDEX "tmp_ws_product_name_pk" ON "tmp_ws_product_name" ("productNameKey")`,
						);
						await tx.$executeRawUnsafe(`ANALYZE "tmp_ws_product_name"`);
					} else {
						await tx.$executeRawUnsafe(
							`CREATE TEMP TABLE "tmp_ws_product_name" ("productNameKey" text PRIMARY KEY, "productId" uuid) ON COMMIT DROP`,
						);
					}

					await tx.$executeRawUnsafe(
						`DROP TABLE IF EXISTS "tmp_product_key_map"`,
					);
					await tx.$executeRaw(
						Prisma.sql`
							CREATE TEMP TABLE "tmp_product_key_map" ON COMMIT DROP AS
							WITH first_per_product AS (
								SELECT DISTINCT ON ("productKey")
									"productKey",
									"effectiveAsin",
									"productNameKey"
								FROM "tmp_sku_product_keys"
								ORDER BY "productKey" ASC, "firstRowNumber" ASC, "id" ASC
							)
							SELECT
								f."productKey",
								COALESCE(pa."productId", pn."productId") AS "productId"
							FROM first_per_product f
							LEFT JOIN "tmp_ws_product_asin" pa
								ON f."effectiveAsin" IS NOT NULL
								AND pa."asin" = f."effectiveAsin"
							LEFT JOIN "tmp_ws_product_name" pn
								ON f."effectiveAsin" IS NULL
								AND pn."productNameKey" = f."productNameKey"
							WHERE COALESCE(pa."productId", pn."productId") IS NOT NULL
						`,
					);
					await tx.$executeRawUnsafe(
						`CREATE UNIQUE INDEX "tmp_product_key_map_pk" ON "tmp_product_key_map" ("productKey")`,
					);
					await tx.$executeRawUnsafe(`ANALYZE "tmp_product_key_map"`);

					const [productCreateStats] = await tx.$queryRaw<
						Array<{
							createdProducts: number;
							fulfillmentFallbackRows: number;
						}>
					>(
						Prisma.sql`
							WITH group_counts AS (
								SELECT "productKey", SUM("rowCount")::int AS "rowCount"
								FROM "tmp_sku_product_keys"
								GROUP BY "productKey"
							),
							first_per_product AS (
								SELECT DISTINCT ON ("productKey")
									"productKey",
									"effectiveAsin",
									"productName",
									"fulfillmentRaw"
								FROM "tmp_sku_product_keys"
								ORDER BY "productKey" ASC, "firstRowNumber" ASC, "id" ASC
							),
							missing_products AS (
								SELECT
									uuidv7() AS "productId",
									f."productKey",
									f."effectiveAsin",
									f."productName",
									${Prisma.raw(sqlNormalizeFulfillment('f."fulfillmentRaw"'))} AS "normalizedFulfillment",
									gc."rowCount"
								FROM first_per_product f
								JOIN group_counts gc ON gc."productKey" = f."productKey"
								LEFT JOIN "tmp_product_key_map" pkm ON pkm."productKey" = f."productKey"
								WHERE pkm."productKey" IS NULL
							),
							inserted_products AS (
								INSERT INTO "product" (
									"id", "workspaceId", "brandId", "productCategoryId",
									"name", "upc", "asin", "salesChannel", "fulfillment",
									"links", "description", "createdById", "createdAt", "updatedAt"
								)
								SELECT
									m."productId",
									${meta.workspaceId}::uuid,
									${unassignedBrand.id}::uuid,
									${unassignedCategory.id}::uuid,
									m."productName",
									NULL,
									m."effectiveAsin",
									${meta.report.salesChannel}::"SalesChannel",
									COALESCE(m."normalizedFulfillment", 'FBM')::"FulfillmentType",
									ARRAY[]::text[],
									NULL,
									${meta.createdById}::uuid,
									now(),
									now()
								FROM missing_products m
								RETURNING "id"
							),
							inserted_map AS (
								INSERT INTO "tmp_product_key_map" ("productKey", "productId")
								SELECT m."productKey", m."productId"
								FROM missing_products m
								ON CONFLICT ("productKey") DO NOTHING
								RETURNING 1
							)
							SELECT
								(SELECT COALESCE(COUNT(*), 0)::int FROM inserted_products) AS "createdProducts",
								(SELECT COALESCE(SUM(CASE WHEN m."normalizedFulfillment" IS NULL THEN m."rowCount" ELSE 0 END), 0)::int FROM missing_products m) AS "fulfillmentFallbackRows",
								(SELECT COALESCE(COUNT(*), 0)::int FROM inserted_map) AS "mappedCount"
						`,
					);

					const createdProducts = productCreateStats?.createdProducts ?? 0;
					const fulfillmentFallbackRows =
						productCreateStats?.fulfillmentFallbackRows ?? 0;
					if (createdProducts > 0) {
						await tx.$executeRawUnsafe(`ANALYZE "tmp_product_key_map"`);
					}

					// Phase 5: Create missing variants (single set-based statement reusing tmp_product_key_map)
					markPhaseEnd("CREATING_PRODUCTS");
					await setFinalizePhase(
						db,
						meta.id,
						"CREATING_VARIANTS",
						params.onPhaseChange,
					);

					const createdVariants = await tx.$executeRaw(
						Prisma.sql`
							WITH mapped_sku AS (
								SELECT
									u."sku",
									u."skuKey",
									u."variantName",
									u."priceCents",
									u."firstRowNumber",
									COALESCE(vt."id", ${unassignedVariantType.id}::uuid) AS "variantTypeId",
									pkm."productId"
								FROM "tmp_unmatched_skus" u
								JOIN "tmp_sku_product_keys" spk ON spk."skuKey" = u."skuKey"
								JOIN "tmp_product_key_map" pkm ON pkm."productKey" = spk."productKey"
								LEFT JOIN "variant_type" vt
									ON vt."workspaceId" = ${meta.workspaceId}::uuid
									AND vt."nameKey" = u."variantTypeKey"
							),
							existing_max AS (
								SELECT "productId", COALESCE(MAX("position"), -1)::int AS "maxPos"
								FROM "variant"
								WHERE "deletedAt" IS NULL
									AND "productId" IN (SELECT DISTINCT "productId" FROM mapped_sku)
								GROUP BY "productId"
							),
							to_insert AS (
								SELECT
									m.*,
									COALESCE(em."maxPos", -1) + (
										ROW_NUMBER() OVER (
											PARTITION BY m."productId"
											ORDER BY m."firstRowNumber" ASC
										)
									)::int AS "position"
								FROM mapped_sku m
								LEFT JOIN existing_max em ON em."productId" = m."productId"
							)
							INSERT INTO "variant" (
								"id", "productId", "workspaceId", "variantTypeId",
								"name", "sku", "skuKey", "position",
								"sellingPrice", "shippingCharged", "cogs", "prepAndLabel",
								"channelInbound", "shippingCost", "inboundWarehouse", "otherCosts",
								"createdAt", "updatedAt"
							)
							SELECT
								uuidv7(),
								t."productId",
								${meta.workspaceId}::uuid,
								t."variantTypeId",
								t."variantName",
								t."sku",
								t."skuKey",
								t."position",
								t."priceCents",
								0, 0, 0, 0, 0, 0, 0,
								now(),
								now()
							FROM to_insert t
							ON CONFLICT ("workspaceId", "skuKey") WHERE "deletedAt" IS NULL DO NOTHING
						`,
					);

					// Phase 6: Snapshot ReportVariantCost for all variants in the report (matched + new)
					markPhaseEnd("CREATING_VARIANTS");
					await setFinalizePhase(
						db,
						meta.id,
						"COPYING_COSTS",
						params.onPhaseChange,
					);

					await tx.$executeRawUnsafe(`DROP TABLE IF EXISTS "tmp_sku_variant"`);
					await tx.$executeRaw(
						Prisma.sql`
							CREATE TEMP TABLE "tmp_sku_variant" ON COMMIT DROP AS
							SELECT
								ds."skuKey",
								v."id" AS "variantId"
							FROM "tmp_report_skus" ds
							JOIN "variant" v
								ON v."workspaceId" = ${meta.workspaceId}::uuid
								AND v."deletedAt" IS NULL
								AND v."skuKey" = ds."skuKey"
						`,
					);
					await tx.$executeRawUnsafe(
						`CREATE UNIQUE INDEX "tmp_sku_variant_pk" ON "tmp_sku_variant" ("skuKey")`,
					);
					await tx.$executeRawUnsafe(`ANALYZE "tmp_sku_variant"`);

					await tx.$executeRaw(
						Prisma.sql`
							INSERT INTO "report_variant_cost" (
								"id", "reportId", "workspaceId", "variantId",
								"salesPriceCents", "cogs", "prepAndLabel", "channelInbound",
								"shippingCost", "inboundWarehouse", "otherCosts"
							)
							SELECT
								uuidv7(),
								${meta.reportId}::uuid,
								${meta.workspaceId}::uuid,
								v."id",
								(v."sellingPrice" + v."shippingCharged"),
								v."cogs",
								v."prepAndLabel",
								v."channelInbound",
								v."shippingCost",
								v."inboundWarehouse",
								v."otherCosts"
							FROM "tmp_sku_variant" tv
							JOIN "variant" v ON v."id" = tv."variantId"
							ON CONFLICT ("reportId", "variantId") DO NOTHING
						`,
					);

					// Phase 7: Insert ReportOrderLine rows
					markPhaseEnd("COPYING_COSTS");
					await setFinalizePhase(
						db,
						meta.id,
						"INSERTING_ORDER_LINES",
						params.onPhaseChange,
					);

					const [lineInsert] = await tx.$queryRaw<
						Array<{ importedRows: number }>
					>(
						Prisma.sql`
							WITH inserted AS (
								INSERT INTO "report_order_line" (
									"id", "reportId", "workspaceId", "salesChannel", "importId",
									"orderId", "orderDate", "status", "statusKey",
									"productName", "productNameKey", "sku", "skuKey",
									"variantId", "quantity", "priceCents", "discountCents", "incentiveCents", "createdAt"
								)
								SELECT
									uuidv7(),
									${meta.reportId}::uuid,
									${meta.workspaceId}::uuid,
									${meta.report.salesChannel}::"SalesChannel",
									${meta.id}::uuid,
									r."orderId",
									r."orderDate",
									r."status",
									r."statusKey",
									r."productName",
									r."productNameKey",
									r."sku",
									r."skuKey",
									tv."variantId",
									r."quantity",
									r."priceCents",
									r."discountCents",
									CASE WHEN ${meta.report.salesChannel}::text = 'WALMART' THEN r."incentiveCents" ELSE 0 END,
									now()
								FROM "report_import_row" r
								JOIN "tmp_sku_variant" tv ON tv."skuKey" = r."skuKey"
								WHERE r."importId" = ${meta.id}::uuid
									AND r."rowState" = 'OK'::"ReportImportRowState"
								ON CONFLICT ("workspaceId", "salesChannel", "orderId", "orderDate", "productNameKey", "skuKey", "statusKey") DO NOTHING
								RETURNING "id"
							)
							SELECT COALESCE(COUNT(*), 0)::int AS "importedRows" FROM inserted
						`,
					);

					const importedRows = lineInsert?.importedRows ?? 0;
					const duplicateExistingRows = Math.max(0, okRowCount - importedRows);
					markPhaseEnd("INSERTING_ORDER_LINES");

					// Phase 8: Delete staging rows and mark COMPLETED
					await tx.$executeRaw(
						Prisma.sql`DELETE FROM "report_import_row" WHERE "importId" = ${meta.id}::uuid`,
					);

					const [doneRow] = await tx.$queryRaw<ReportImportRowRecord[]>(
						Prisma.sql`
							UPDATE "report_import"
							SET
								"status" = 'COMPLETED'::"ReportImportStatus",
								"phase" = 'COMPLETED',
								"duplicateInFileRows" = ${duplicateInFileRows},
								"duplicateExistingRows" = ${duplicateExistingRows},
								"importedRows" = ${importedRows},
								"createdProducts" = ${createdProducts},
								"createdVariants" = ${createdVariants},
								"fulfillmentFallbackRows" = ${fulfillmentFallbackRows},
								"multiPriceSkus" = ${multiPriceSkus},
								"finishedAt" = now(),
								"updatedAt" = now()
							WHERE "id" = ${meta.id}::uuid
							RETURNING
								"id", "reportId", "workspaceId", "status", "phase",
								"totalRows", "processedRows", "invalidRows",
								"duplicateInFileRows", "duplicateExistingRows", "skippedRows",
								"importedRows", "blankSkuRows", "createdProducts", "createdVariants",
								"fulfillmentFallbackRows", "multiPriceSkus", "statusCounts", "errorSamples", "errorCounts",
								"failureCode", "failureMessage", "startedAt", "finishedAt", "updatedAt"
						`,
					);

					if (!doneRow) {
						throw new AppError(
							500,
							"Failed to mark import COMPLETED",
							"FINALIZE_FAILED",
						);
					}
					markPhaseEnd("CLEANUP");
					logger.info(
						{
							importId: meta.id,
							workspaceId: meta.workspaceId,
							phaseDurationsMs,
							importedRows,
							duplicateInFileRows,
							duplicateExistingRows,
							createdProducts,
							createdVariants,
						},
						"Completed report import finalize",
					);
					return doneRow;
				},
				{
					maxWait: 10_000,
					timeout: txTimeoutMs + 15_000,
				},
			);

			await db.$executeRaw(Prisma.sql`ANALYZE "report_order_line"`);
			await db.$executeRaw(Prisma.sql`ANALYZE "report_variant_cost"`);

			return toReportImportDto(completed);
		} catch (err) {
			if (err instanceof LockBusyError) {
				if (Date.now() < deadline) {
					if (!reportedLockWait) {
						reportedLockWait = true;
						await setFinalizePhase(
							db,
							meta.id,
							"WAITING_FOR_LOCK",
							params.onPhaseChange,
						);
					}
					await new Promise((resolve) => setTimeout(resolve, lockPollMs));
					continue;
				}
				const [reverted] = await db.$queryRaw<ReportImportRowRecord[]>(
					Prisma.sql`
						UPDATE "report_import"
						SET
							"status" = 'READY'::"ReportImportStatus",
							"phase" = 'READY',
							"failureCode" = 'WORKSPACE_BUSY',
							"failureMessage" = 'Another import in this workspace is currently finalizing; please retry.',
							"updatedAt" = now()
						WHERE "id" = ${meta.id}::uuid
							AND "status" = 'FINALIZING'::"ReportImportStatus"
						RETURNING
							"id", "reportId", "workspaceId", "status", "phase",
							"totalRows", "processedRows", "invalidRows",
							"duplicateInFileRows", "duplicateExistingRows", "skippedRows",
							"importedRows", "blankSkuRows", "createdProducts", "createdVariants",
							"fulfillmentFallbackRows", "multiPriceSkus", "statusCounts", "errorSamples", "errorCounts",
							"failureCode", "failureMessage", "startedAt", "finishedAt", "updatedAt"
					`,
				);
				return reverted ? toReportImportDto(reverted) : null;
			}

			const safeCode = err instanceof AppError ? err.code : "FINALIZE_FAILED";
			const safeMessage =
				err instanceof AppError
					? err.message
					: "Failed to finalize report import";

			logger.error(
				{
					importId: meta.id,
					reportId: meta.reportId,
					workspaceId: meta.workspaceId,
					err: err instanceof Error ? err.message : "Unknown finalize error",
				},
				"Report import finalize failed",
			);

			// Keep staging rows so finalize can be retried after FAILED
			await db.$executeRaw(
				Prisma.sql`
					UPDATE "report_import"
					SET
						"status" = 'FAILED'::"ReportImportStatus",
						"phase" = 'FAILED',
						"failureCode" = ${safeCode},
						"failureMessage" = ${safeMessage},
						"finishedAt" = now(),
						"updatedAt" = now()
					WHERE "id" = ${meta.id}::uuid
						AND "status" = 'FINALIZING'::"ReportImportStatus"
				`,
			);

			throw err;
		}
	}
}

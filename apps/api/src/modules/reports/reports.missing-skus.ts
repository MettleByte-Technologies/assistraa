import {
	type MissingSkuGroupDto,
	type MissingSkuListResponseDto,
	type MissingSkuUpdateInput,
	type MissingSkuUpdateResponseDto,
	normalizeSku,
	type ReportImportDto,
	type ReportImportStatus,
} from "@workspace/shared";
import { z } from "zod";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import { resolveWorkspaceCatalogAccess } from "../catalog/catalog-lookup";
import {
	type ReportImportRowRecord,
	toReportImportDto,
} from "./reports.service";

export const missingSkuQuerySchema = z.object({
	cursor: z.string().trim().min(1).max(1_000).optional(),
	limit: z.preprocess(
		(val) => (val === "" || val === undefined ? undefined : val),
		z.coerce.number().int().min(1).max(200).default(50),
	),
});

export type MissingSkuQuery = z.infer<typeof missingSkuQuerySchema>;

function encodeGroupKey(productNameKey: string, variantKey: string): string {
	return Buffer.from(
		JSON.stringify([productNameKey, variantKey]),
		"utf8",
	).toString("base64url");
}

function decodeGroupKey(groupKey: string): {
	productNameKey: string;
	variantKey: string;
} {
	try {
		const parsed: unknown = JSON.parse(
			Buffer.from(groupKey, "base64url").toString("utf8"),
		);
		if (
			Array.isArray(parsed) &&
			parsed.length === 2 &&
			typeof parsed[0] === "string" &&
			typeof parsed[1] === "string"
		) {
			return { productNameKey: parsed[0], variantKey: parsed[1] };
		}
	} catch {
		// fall through to error
	}
	throw new AppError(
		400,
		"Invalid missing-SKU cursor or groupKey",
		"VALIDATION_ERROR",
	);
}

export async function listMissingSkuGroups(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		importId: string;
		query: MissingSkuQuery;
	},
): Promise<MissingSkuListResponseDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const imp = await db.reportImport.findFirst({
		where: {
			id: params.importId,
			reportId: params.reportId,
			workspaceId: workspace.id,
		},
		select: { id: true, status: true },
	});

	if (!imp) {
		throw new AppError(404, "Report import not found");
	}
	if (imp.status !== "NEEDS_SKUS") {
		throw new AppError(
			409,
			`Missing SKUs are only available in NEEDS_SKUS state (current: ${imp.status})`,
			"CONFLICT",
		);
	}

	const after = params.query.cursor
		? decodeGroupKey(params.query.cursor)
		: null;
	const takePlusOne = params.query.limit + 1;

	const rows = await db.$queryRaw<
		Array<{
			productNameKey: string;
			variantKey: string;
			productName: string;
			variantName: string | null;
			variantType: string | null;
			rowCount: number;
		}>
	>(
		after
			? Prisma.sql`
				SELECT
					"productNameKey",
					COALESCE("variantName", '') AS "variantKey",
					MIN("productName") AS "productName",
					NULLIF(MIN(COALESCE("variantName", '')), '') AS "variantName",
					NULLIF(MIN(COALESCE("variantType", '')), '') AS "variantType",
					COUNT(*)::int AS "rowCount"
				FROM "report_import_row"
				WHERE "importId" = ${imp.id}::uuid
					AND "rowState" = 'OK'::"ReportImportRowState"
					AND "skuKey" IS NULL
					AND ("productNameKey", COALESCE("variantName", '')) > (${after.productNameKey}, ${after.variantKey})
				GROUP BY "productNameKey", COALESCE("variantName", '')
				ORDER BY "productNameKey" ASC, COALESCE("variantName", '') ASC
				LIMIT ${takePlusOne}
			`
			: Prisma.sql`
				SELECT
					"productNameKey",
					COALESCE("variantName", '') AS "variantKey",
					MIN("productName") AS "productName",
					NULLIF(MIN(COALESCE("variantName", '')), '') AS "variantName",
					NULLIF(MIN(COALESCE("variantType", '')), '') AS "variantType",
					COUNT(*)::int AS "rowCount"
				FROM "report_import_row"
				WHERE "importId" = ${imp.id}::uuid
					AND "rowState" = 'OK'::"ReportImportRowState"
					AND "skuKey" IS NULL
				GROUP BY "productNameKey", COALESCE("variantName", '')
				ORDER BY "productNameKey" ASC, COALESCE("variantName", '') ASC
				LIMIT ${takePlusOne}
			`,
	);

	const hasMore = rows.length > params.query.limit;
	const page = hasMore ? rows.slice(0, params.query.limit) : rows;
	const items: MissingSkuGroupDto[] = page.map((r) => ({
		groupKey: encodeGroupKey(r.productNameKey, r.variantKey),
		productName: r.productName,
		variantName: r.variantName,
		variantType: r.variantType,
		rowCount: r.rowCount,
	}));

	const last = page[page.length - 1];
	const nextCursor =
		hasMore && last
			? encodeGroupKey(last.productNameKey, last.variantKey)
			: null;

	return { items, nextCursor };
}

export async function updateMissingSkus(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		importId: string;
		input: MissingSkuUpdateInput;
	},
): Promise<MissingSkuUpdateResponseDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const warnings: string[] = [];
	const seenSkuGroups = new Map<string, string>();
	const warnedSkus = new Set<string>();

	const decodedItems = params.input.items.map((item) => {
		const { productNameKey, variantKey } = decodeGroupKey(item.groupKey);
		const normalized = normalizeSku(item.sku);
		if ("code" in normalized || !normalized.sku || !normalized.skuKey) {
			throw new AppError(400, "Invalid SKU format", "VALIDATION_ERROR");
		}
		const prevGroup = seenSkuGroups.get(normalized.skuKey);
		if (prevGroup !== undefined && prevGroup !== item.groupKey) {
			if (!warnedSkus.has(normalized.skuKey)) {
				warnedSkus.add(normalized.skuKey);
				warnings.push(
					`SKU "${normalized.sku}" was assigned to multiple product groups; finalize will link it to the first matching product.`,
				);
			}
		} else {
			seenSkuGroups.set(normalized.skuKey, item.groupKey);
		}
		return {
			productNameKey,
			variantKey,
			sku: normalized.sku,
			skuKey: normalized.skuKey,
		};
	});

	return db.$transaction(async (tx) => {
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
		if (existing.status !== "NEEDS_SKUS") {
			throw new AppError(
				409,
				`Missing SKUs can only be updated in NEEDS_SKUS state (current: ${existing.status})`,
				"CONFLICT",
			);
		}

		let updatedRows = 0;
		for (const item of decodedItems) {
			const count = await tx.$executeRaw(
				Prisma.sql`
					UPDATE "report_import_row"
					SET "sku" = ${item.sku}, "skuKey" = ${item.skuKey}
					WHERE "importId" = ${existing.id}::uuid
						AND "rowState" = 'OK'::"ReportImportRowState"
						AND "skuKey" IS NULL
						AND "productNameKey" = ${item.productNameKey}
						AND COALESCE("variantName", '') = ${item.variantKey}
				`,
			);
			updatedRows += count;
		}

		const [remainingRow] = await tx.$queryRaw<Array<{ remaining: number }>>(
			Prisma.sql`
				SELECT COALESCE(COUNT(*), 0)::int AS "remaining"
				FROM "report_import_row"
				WHERE "importId" = ${existing.id}::uuid
					AND "rowState" = 'OK'::"ReportImportRowState"
					AND "skuKey" IS NULL
			`,
		);

		const remainingBlankSkuRows = remainingRow?.remaining ?? 0;
		const nextStatus: ReportImportStatus =
			remainingBlankSkuRows === 0 ? "READY" : "NEEDS_SKUS";

		await tx.$executeRaw(
			Prisma.sql`
				UPDATE "report_import"
				SET
					"blankSkuRows" = ${remainingBlankSkuRows},
					"status" = ${nextStatus}::"ReportImportStatus",
					"phase" = ${nextStatus},
					"updatedAt" = now()
				WHERE "id" = ${existing.id}::uuid
			`,
		);

		return {
			updatedRows,
			remainingBlankSkuRows,
			status: nextStatus,
			warnings,
		};
	});
}

export async function skipMissingSkus(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		importId: string;
	},
): Promise<ReportImportDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const updated = await db.$transaction(async (tx) => {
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
		if (existing.status !== "NEEDS_SKUS") {
			throw new AppError(
				409,
				`Missing SKUs can only be skipped in NEEDS_SKUS state (current: ${existing.status})`,
				"CONFLICT",
			);
		}

		const skippedCount = await tx.$executeRaw(
			Prisma.sql`
				UPDATE "report_import_row"
				SET "rowState" = 'SKIPPED'::"ReportImportRowState"
				WHERE "importId" = ${existing.id}::uuid
					AND "rowState" = 'OK'::"ReportImportRowState"
					AND "skuKey" IS NULL
			`,
		);

		const [row] = await tx.$queryRaw<ReportImportRowRecord[]>(
			Prisma.sql`
				UPDATE "report_import"
				SET
					"skippedRows" = "skippedRows" + ${skippedCount},
					"blankSkuRows" = 0,
					"status" = 'READY'::"ReportImportStatus",
					"phase" = 'READY',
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

	return toReportImportDto(updated);
}

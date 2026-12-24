import type { ReportImportDto, ReportImportStatus } from "@workspace/shared";
import { env } from "../../config/env";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import { logger } from "../../lib/logger";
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

function extractPgErrorCode(err: unknown): string | null {
	if (
		err instanceof Prisma.PrismaClientKnownRequestError &&
		typeof err.meta?.code === "string"
	) {
		return err.meta.code;
	}
	if (
		typeof err === "object" &&
		err !== null &&
		"code" in err &&
		typeof err.code === "string"
	) {
		return err.code;
	}
	return null;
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
					const [begin] = await tx.$queryRaw<
						Array<{
							reportId: string;
							workspaceId: string;
							createdById: string;
							salesChannel: string;
						}>
					>(
						Prisma.sql`
							SELECT *
							FROM public.fn_finalize_begin(
								${meta.id}::uuid,
								${txTimeoutMs}::int
							)
						`,
					);
					if (!begin) {
						return null;
					}

					// Phase 1: Dedupe inside the file
					await setFinalizePhase(db, meta.id, "DEDUPING", params.onPhaseChange);
					const [dedupeStats] = await tx.$queryRaw<
						Array<{ dupInFile: number; okRows: number; multiPriceSkus: number }>
					>(
						Prisma.sql`
							SELECT * FROM public.fn_finalize_phase_dedupe(${meta.id}::uuid)
						`,
					);

					// Phase 2: Ensure Unassigned & CSV VariantType lookups
					await setFinalizePhase(
						db,
						meta.id,
						"ENSURING_LOOKUPS",
						params.onPhaseChange,
					);
					const [lookups] = await tx.$queryRaw<
						Array<{
							unassignedBrandId: string;
							unassignedCategoryId: string;
							unassignedVtId: string;
						}>
					>(
						Prisma.sql`
							SELECT *
							FROM public.fn_finalize_phase_lookups(
								${meta.id}::uuid,
								${begin.workspaceId}::uuid,
								${begin.createdById}::uuid
							)
						`,
					);
					if (!lookups) {
						throw new AppError(
							500,
							"Failed to ensure Unassigned lookups",
							"FINALIZE_FAILED",
						);
					}

					// Phases 3 & 4: Match SKUs & Create missing products
					await setFinalizePhase(
						db,
						meta.id,
						"MATCHING_VARIANTS",
						params.onPhaseChange,
					);
					await setFinalizePhase(
						db,
						meta.id,
						"CREATING_PRODUCTS",
						params.onPhaseChange,
					);
					const [productStats] = await tx.$queryRaw<
						Array<{
							createdProducts: number;
							fulfillmentFallbackRows: number;
						}>
					>(
						Prisma.sql`
							SELECT *
							FROM public.fn_finalize_phase_products(
								${meta.id}::uuid,
								${begin.workspaceId}::uuid,
								${begin.createdById}::uuid,
								${begin.salesChannel}::text,
								${lookups.unassignedBrandId}::uuid,
								${lookups.unassignedCategoryId}::uuid
							)
						`,
					);

					// Phase 5: Create missing variants
					await setFinalizePhase(
						db,
						meta.id,
						"CREATING_VARIANTS",
						params.onPhaseChange,
					);
					const [variantStats] = await tx.$queryRaw<
						Array<{ createdVariants: number }>
					>(
						Prisma.sql`
							SELECT public.fn_finalize_phase_variants(
								${begin.workspaceId}::uuid,
								${lookups.unassignedVtId}::uuid
							) AS "createdVariants"
						`,
					);

					// Phase 6: Snapshot ReportVariantCost
					await setFinalizePhase(
						db,
						meta.id,
						"COPYING_COSTS",
						params.onPhaseChange,
					);
					await tx.$executeRaw(
						Prisma.sql`
							SELECT public.fn_finalize_phase_costs(
								${begin.reportId}::uuid,
								${begin.workspaceId}::uuid
							)
						`,
					);

					// Phase 7: Insert ReportOrderLine rows
					await setFinalizePhase(
						db,
						meta.id,
						"INSERTING_ORDER_LINES",
						params.onPhaseChange,
					);
					const [lineStats] = await tx.$queryRaw<
						Array<{ importedRows: number }>
					>(
						Prisma.sql`
							SELECT public.fn_finalize_phase_order_lines(
								${meta.id}::uuid,
								${begin.reportId}::uuid,
								${begin.workspaceId}::uuid,
								${begin.salesChannel}::text
							) AS "importedRows"
						`,
					);

					// Phase 8: Cleanup staging & mark COMPLETED
					await setFinalizePhase(db, meta.id, "CLEANUP", params.onPhaseChange);
					const [doneRow] = await tx.$queryRaw<ReportImportRowRecord[]>(
						Prisma.sql`
							SELECT *
							FROM public.fn_finalize_phase_cleanup(
								${meta.id}::uuid,
								${dedupeStats?.dupInFile ?? 0}::int,
								${dedupeStats?.okRows ?? 0}::int,
								${dedupeStats?.multiPriceSkus ?? 0}::int,
								${productStats?.createdProducts ?? 0}::int,
								${variantStats?.createdVariants ?? 0}::int,
								${productStats?.fulfillmentFallbackRows ?? 0}::int,
								${lineStats?.importedRows ?? 0}::int
							)
						`,
					);
					return doneRow ?? null;
				},
				{
					maxWait: 10_000,
					timeout: txTimeoutMs + 15_000,
				},
			);

			if (!completed) {
				return null;
			}

			await db.$executeRaw(Prisma.sql`ANALYZE "report_order_line"`);
			await db.$executeRaw(Prisma.sql`ANALYZE "report_variant_cost"`);

			if (params.onPhaseChange) {
				await params.onPhaseChange("COMPLETED");
			}

			logger.info(
				{
					importId: meta.id,
					workspaceId: meta.workspaceId,
					importedRows: completed.importedRows,
					duplicateInFileRows: completed.duplicateInFileRows,
					duplicateExistingRows: completed.duplicateExistingRows,
					createdProducts: completed.createdProducts,
					createdVariants: completed.createdVariants,
				},
				"Completed report import finalize",
			);

			return toReportImportDto(completed);
		} catch (err) {
			const pgCode = extractPgErrorCode(err);

			if (
				err instanceof LockBusyError ||
				pgCode === "55P03" ||
				(err instanceof Error &&
					err.message.includes("Workspace finalize lock busy"))
			) {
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

			const normalizedErr =
				err instanceof Error &&
				err.message.includes("Import still has rows with blank SKU")
					? new AppError(
							409,
							"Import still has rows with blank SKU",
							"CONFLICT",
						)
					: err;

			const safeCode =
				normalizedErr instanceof AppError
					? normalizedErr.code
					: "FINALIZE_FAILED";
			const safeMessage =
				normalizedErr instanceof AppError
					? normalizedErr.message
					: "Failed to finalize report import";

			logger.error(
				{
					importId: meta.id,
					reportId: meta.reportId,
					workspaceId: meta.workspaceId,
					err:
						normalizedErr instanceof Error
							? normalizedErr.message
							: "Unknown finalize error",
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

			throw normalizedErr;
		}
	}
}

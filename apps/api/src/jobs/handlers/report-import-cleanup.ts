import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { logger } from "../../lib/logger";

const STALE_IMPORT_MINUTES = 20;
const FAILED_STAGING_RETENTION_HOURS = 1;
const STAGING_RETENTION_HOURS = 24;
const CLEANUP_BATCH_SIZE = 10_000;

export async function sweepStaleReportImports(
	db: PrismaClient,
): Promise<{ markedStale: number; deletedStagingRows: number }> {
	const markedStale = await db.$executeRaw(
		Prisma.sql`
			UPDATE "report_import"
			SET
				"status" = 'FAILED'::"ReportImportStatus",
				"phase" = 'FAILED',
				"failureCode" = 'STALE_IMPORT',
				"failureMessage" = 'Import timed out before completion',
				"finishedAt" = now(),
				"updatedAt" = now()
			WHERE "status" IN ('UPLOADING'::"ReportImportStatus", 'FINALIZING'::"ReportImportStatus")
				AND "updatedAt" < now() - (${STALE_IMPORT_MINUTES} * interval '1 minute')
		`,
	);

	let deletedStagingRows = 0;
	while (true) {
		const deleted = await db.$executeRaw(
			Prisma.sql`
				WITH to_delete AS (
					SELECT r."id"
					FROM "report_import_row" r
					JOIN "report_import" i ON i."id" = r."importId"
					WHERE i."status" = 'CANCELLED'::"ReportImportStatus"
						OR (
							i."status" = 'FAILED'::"ReportImportStatus"
							AND (
								i."failureCode" = 'STALE_IMPORT'
								OR i."updatedAt" < now() - (${FAILED_STAGING_RETENTION_HOURS} * interval '1 hour')
							)
						)
						OR (
							i."status" <> 'COMPLETED'::"ReportImportStatus"
							AND i."updatedAt" < now() - (${STAGING_RETENTION_HOURS} * interval '1 hour')
						)
					LIMIT ${CLEANUP_BATCH_SIZE}
				)
				DELETE FROM "report_import_row" r
				USING to_delete
				WHERE r."id" = to_delete."id"
			`,
		);
		deletedStagingRows += deleted;
		if (deleted < CLEANUP_BATCH_SIZE) {
			break;
		}
	}

	logger.info(
		{ markedStale, deletedStagingRows },
		"Completed stale report import sweep",
	);
	return { markedStale, deletedStagingRows };
}

export function createReportImportCleanupHandler(deps: { db: PrismaClient }) {
	return async (jobs: Array<{ id: string }>): Promise<void> => {
		for (const _job of jobs) {
			await sweepStaleReportImports(deps.db);
		}
	};
}

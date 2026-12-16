import type { PrismaClient } from "../../generated/prisma/client";
import { finalizeReportImport } from "../../modules/reports/reports.finalize";

export function createReportImportFinalizeHandler(deps: { db: PrismaClient }) {
	return async (
		jobs: Array<{ id: string; data: { importId: string } }>,
	): Promise<void> => {
		for (const job of jobs) {
			if (!job.data?.importId) continue;
			await finalizeReportImport(deps.db, { importId: job.data.importId });
		}
	};
}

import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PgBoss } from "pg-boss";
import { env } from "../config/env";
import { PrismaClient } from "../generated/prisma/client";
import { logger } from "../lib/logger";
import { prisma } from "../lib/prisma";
import { createImageStorageRegistry } from "../lib/storage/storage-registry";
import { createMediaOrphanCleanupHandler } from "./handlers/media-orphan-cleanup";
import { createReportImportCleanupHandler } from "./handlers/report-import-cleanup";
import { createReportImportFinalizeHandler } from "./handlers/report-import-finalize";

export const QUEUES = {
	SEND_EMAIL: "send-email",
	MEDIA_ORPHAN_CLEANUP: "media-orphan-cleanup",
	REPORT_IMPORT_FINALIZE: "report-import-finalize",
	REPORT_IMPORT_CLEANUP: "report-import-cleanup",
} as const;

export const boss = new PgBoss(env.resolvedDirectUrl);

boss.on("error", (err) => {
	logger.error(err, "pg-boss error");
});

function createFinalizeDb(): PrismaClient {
	if (env.resolvedDirectUrl === env.resolvedDatabaseUrl) {
		return prisma;
	}
	const pool = new Pool({
		connectionString: env.resolvedDirectUrl,
		max: 5,
		idleTimeoutMillis: 30_000,
		connectionTimeoutMillis: 15_000,
		keepAlive: true,
	});
	const adapter = new PrismaPg(pool, { disposeExternalPool: true });
	return new PrismaClient({ adapter });
}

export async function startJobs() {
	const storageRegistry = createImageStorageRegistry(env);
	const finalizeDb = createFinalizeDb();

	await boss.start();
	await boss.createQueue(QUEUES.SEND_EMAIL);
	await boss.work(QUEUES.SEND_EMAIL, async ([job]) => {
		logger.info({ job }, "Processing job");
	});

	await boss.createQueue(QUEUES.MEDIA_ORPHAN_CLEANUP);
	await boss.work(
		QUEUES.MEDIA_ORPHAN_CLEANUP,
		createMediaOrphanCleanupHandler({ db: prisma, storageRegistry }),
	);
	await boss.schedule(QUEUES.MEDIA_ORPHAN_CLEANUP, "0 * * * *");

	await boss.createQueue(QUEUES.REPORT_IMPORT_FINALIZE);
	await boss.work(
		QUEUES.REPORT_IMPORT_FINALIZE,
		{ localConcurrency: 2 },
		createReportImportFinalizeHandler({ db: finalizeDb }),
	);

	await boss.createQueue(QUEUES.REPORT_IMPORT_CLEANUP);
	await boss.work(
		QUEUES.REPORT_IMPORT_CLEANUP,
		createReportImportCleanupHandler({ db: prisma }),
	);
	await boss.schedule(QUEUES.REPORT_IMPORT_CLEANUP, "*/10 * * * *");
}

import { PgBoss } from "pg-boss";
import { env } from "../config/env";
import { logger } from "../lib/logger";
import { prisma } from "../lib/prisma";
import { createImageStorageRegistry } from "../lib/storage/storage-registry";
import { createMediaOrphanCleanupHandler } from "./handlers/media-orphan-cleanup";

export const QUEUES = {
	SEND_EMAIL: "send-email",
	MEDIA_ORPHAN_CLEANUP: "media-orphan-cleanup",
} as const;

export const boss = new PgBoss(env.DATABASE_URL);

boss.on("error", (err) => {
	logger.error(err, "pg-boss error");
});

export async function startJobs() {
	const storageRegistry = createImageStorageRegistry(env);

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
}

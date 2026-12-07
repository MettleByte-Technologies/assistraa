import { PgBoss } from "pg-boss";
import { env } from "../config/env";
import { logger } from "../lib/logger";

export const QUEUES = {
	SEND_EMAIL: "send-email",
} as const;

export const boss = new PgBoss(env.DATABASE_URL);

boss.on("error", (err) => {
	logger.error(err, "pg-boss error");
});

export async function startJobs() {
	await boss.start();
	await boss.createQueue(QUEUES.SEND_EMAIL);
	await boss.work(QUEUES.SEND_EMAIL, async ([job]) => {
		logger.info({ job }, "Processing job");
	});
}

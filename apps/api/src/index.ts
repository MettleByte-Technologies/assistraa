import { app } from "./app";
import { env } from "./config/env";
import { startJobs } from "./jobs/boss";
import { logger } from "./lib/logger";

await startJobs();

app.listen(env.PORT, () => {
	logger.info(`API server listening on port ${env.PORT}`);
});

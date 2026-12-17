import { app } from "./app";
import { env } from "./config/env";
import { startJobs } from "./jobs/boss";
import { assertRequiredAssetsExist } from "./lib/assets";
import { logger } from "./lib/logger";
import { REPORT_UPLOAD_REQUEST_TIMEOUT_MS } from "./modules/reports/reports.ingest";

assertRequiredAssetsExist();
await startJobs();

const server = app.listen(env.PORT, () => {
	logger.info(`API server listening on port ${env.PORT}`);
});
// Node http.Server enforces requestTimeout globally (cannot be set per route);
// reverse proxies should keep short timeouts everywhere except PUT .../imports/:importId/file.
server.requestTimeout = REPORT_UPLOAD_REQUEST_TIMEOUT_MS;

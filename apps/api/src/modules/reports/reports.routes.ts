import express, {
	type Router as ExpressRouter,
	type NextFunction,
	type Request,
	type Response,
	Router,
} from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import {
	cancelReportImportController,
	createReportController,
	createReportImportController,
	deleteReportOrderLineController,
	finalizeReportImportController,
	getReportController,
	getReportImportController,
	getReportOrdersSummaryController,
	listMissingSkusController,
	listReportOrdersController,
	listReportsController,
	skipMissingSkusController,
	updateMissingSkusController,
	uploadReportImportFileController,
} from "./reports.controller";
import { REPORT_UPLOAD_REQUEST_TIMEOUT_MS } from "./reports.ingest";

function extractAuthUserId(locals: Record<string, unknown>): string | null {
	const authUser = locals.authUser;
	if (
		typeof authUser === "object" &&
		authUser !== null &&
		"id" in authUser &&
		typeof authUser.id === "string"
	) {
		return authUser.id;
	}
	return null;
}

const reportWriteLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 60,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

const importCreateLimiter = rateLimit({
	windowMs: 60 * 60 * 1000,
	limit: 10,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

export const importStatusLimiter = rateLimit({
	windowMs: 5 * 60 * 1000,
	limit: 1_000,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

function extendUploadTimeout(
	req: Request,
	res: Response,
	next: NextFunction,
): void {
	req.setTimeout(REPORT_UPLOAD_REQUEST_TIMEOUT_MS);
	res.setTimeout(REPORT_UPLOAD_REQUEST_TIMEOUT_MS);
	next();
}

export const reportsRoutes: ExpressRouter = Router({ mergeParams: true });

reportsRoutes.get("/", listReportsController);

reportsRoutes.post(
	"/",
	express.json(),
	reportWriteLimiter,
	createReportController,
);
reportsRoutes.get("/:reportId", getReportController);
reportsRoutes.get("/:reportId/orders", listReportOrdersController);
reportsRoutes.get(
	"/:reportId/orders/summary",
	getReportOrdersSummaryController,
);
reportsRoutes.delete(
	"/:reportId/orders/:lineId",
	reportWriteLimiter,
	deleteReportOrderLineController,
);
reportsRoutes.post(
	"/:reportId/imports",
	express.json(),
	importCreateLimiter,
	createReportImportController,
);
reportsRoutes.put(
	"/:reportId/imports/:importId/file",
	extendUploadTimeout,
	reportWriteLimiter,
	uploadReportImportFileController,
);
reportsRoutes.get(
	"/:reportId/imports/:importId",
	importStatusLimiter,
	getReportImportController,
);
reportsRoutes.post(
	"/:reportId/imports/:importId/cancel",
	reportWriteLimiter,
	cancelReportImportController,
);
reportsRoutes.get(
	"/:reportId/imports/:importId/missing-skus",
	listMissingSkusController,
);
reportsRoutes.put(
	"/:reportId/imports/:importId/missing-skus",
	express.json(),
	reportWriteLimiter,
	updateMissingSkusController,
);
reportsRoutes.post(
	"/:reportId/imports/:importId/missing-skus/skip",
	reportWriteLimiter,
	skipMissingSkusController,
);
reportsRoutes.post(
	"/:reportId/imports/:importId/finalize",
	reportWriteLimiter,
	finalizeReportImportController,
);

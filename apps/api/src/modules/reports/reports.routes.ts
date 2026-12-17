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
	completeReportController,
	createReportController,
	createReportExportTicketController,
	createReportFixedExpenseController,
	createReportImportController,
	deleteReportController,
	deleteReportFixedExpenseController,
	deleteReportOrderLineController,
	finalizeReportImportController,
	getReportController,
	getReportCostsSummaryController,
	getReportImportController,
	getReportOrdersSummaryController,
	getReportSummaryController,
	listMissingSkusController,
	listReportCostsController,
	listReportFixedExpensesController,
	listReportOrdersController,
	listReportsController,
	patchReportSummaryInputsController,
	patchReportVariantCostController,
	skipMissingSkusController,
	updateMissingSkusController,
	updateReportFixedExpenseController,
	uploadReportImportFileController,
} from "./reports.controller";
import { EXPORT_ROUTE_TIMEOUT_MS } from "./reports.export";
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

const reportCostAutoSaveLimiter = rateLimit({
	windowMs: 5 * 60 * 1000,
	limit: 600,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

export const reportExportLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 10,
	standardHeaders: true,
	legacyHeaders: false,
	message: {
		success: false,
		error: {
			code: "TOO_MANY_REQUESTS",
			message: "Too many export requests. Please try again in a minute.",
		},
	},
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

export function extendExportTimeout(
	req: Request,
	res: Response,
	next: NextFunction,
): void {
	req.setTimeout(EXPORT_ROUTE_TIMEOUT_MS);
	res.setTimeout(EXPORT_ROUTE_TIMEOUT_MS);
	next();
}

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
reportsRoutes.get("/:reportId/costs", listReportCostsController);
reportsRoutes.get("/:reportId/costs/summary", getReportCostsSummaryController);
reportsRoutes.patch(
	"/:reportId/costs/:variantId",
	express.json(),
	reportCostAutoSaveLimiter,
	patchReportVariantCostController,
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

reportsRoutes.get(
	"/:reportId/fixed-expenses",
	listReportFixedExpensesController,
);
reportsRoutes.post(
	"/:reportId/fixed-expenses",
	express.json(),
	reportWriteLimiter,
	createReportFixedExpenseController,
);
reportsRoutes.patch(
	"/:reportId/fixed-expenses/:expenseId",
	express.json(),
	reportWriteLimiter,
	updateReportFixedExpenseController,
);
reportsRoutes.delete(
	"/:reportId/fixed-expenses/:expenseId",
	reportWriteLimiter,
	deleteReportFixedExpenseController,
);
reportsRoutes.patch(
	"/:reportId/summary-inputs",
	express.json(),
	reportCostAutoSaveLimiter,
	patchReportSummaryInputsController,
);
reportsRoutes.get("/:reportId/summary", getReportSummaryController);
reportsRoutes.post(
	"/:reportId/complete",
	reportWriteLimiter,
	completeReportController,
);
reportsRoutes.post(
	"/:reportId/export/:format/ticket",
	reportExportLimiter,
	createReportExportTicketController,
);
reportsRoutes.delete("/:reportId", reportWriteLimiter, deleteReportController);

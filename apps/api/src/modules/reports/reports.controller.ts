import {
	createReportFixedExpenseSchema,
	createReportImportSchema,
	createReportSchema,
	missingSkuUpdateSchema,
	patchReportSummaryInputsSchema,
	patchReportVariantCostSchema,
	reportCostsQuerySchema,
	reportListQuerySchema,
	reportOrdersQuerySchema,
	updateReportFixedExpenseSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { boss, QUEUES } from "../../jobs/boss";
import { AppError } from "../../lib/app-error";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import {
	getReportCostsSummary,
	listReportCosts,
	patchReportVariantCost,
} from "./reports.costs";
import {
	assertReportExportable,
	exportReportPdf,
	streamReportCsvExport,
} from "./reports.export";
import {
	consumeExportTicket,
	createExportTicket,
	hasCsvConcurrencyCapacity,
} from "./reports.export-tickets";
import {
	enqueueReportImportFinalize,
	REPORT_FINALIZE_JOB_EXPIRE_SECONDS,
} from "./reports.finalize";
import { ingestReportCsvStream } from "./reports.ingest";
import {
	listMissingSkuGroups,
	missingSkuQuerySchema,
	skipMissingSkus,
	updateMissingSkus,
} from "./reports.missing-skus";
import {
	deleteReportOrderLine,
	getReportOrdersSummary,
	listReportOrders,
} from "./reports.orders";
import {
	cancelReportImport,
	createReport,
	createReportImport,
	getReport,
	getReportImport,
	listReports,
} from "./reports.service";
import {
	completeReport,
	createReportFixedExpense,
	deleteReport,
	deleteReportFixedExpense,
	getReportSummary,
	listReportFixedExpenses,
	patchReportSummaryInputs,
	updateReportFixedExpense,
} from "./reports.summary";

const workspaceIdSchema = z.uuid();
const reportIdSchema = z.uuid();
const importIdSchema = z.uuid();
const lineIdSchema = z.uuid();
const variantIdSchema = z.uuid();
const expenseIdSchema = z.uuid();

export async function listReportsController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const query = reportListQuerySchema.parse(req.query);
	const data = await listReports(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		query,
	});
	sendSuccess(res, data);
}

export async function createReportController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const input = createReportSchema.parse(req.body);
	const data = await createReport(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		input,
	});
	sendSuccess(res, data, 201);
}

export async function getReportController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const data = await getReport(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
	});
	sendSuccess(res, data);
}

export async function listReportOrdersController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const query = reportOrdersQuerySchema.parse(req.query);
	const data = await listReportOrders(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		query,
	});
	sendSuccess(res, data);
}

export async function getReportOrdersSummaryController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const data = await getReportOrdersSummary(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
	});
	sendSuccess(res, data);
}

export async function deleteReportOrderLineController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const lineId = lineIdSchema.parse(req.params.lineId);
	await deleteReportOrderLine(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		lineId,
	});
	res.status(204).send();
}

export async function listReportCostsController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const query = reportCostsQuerySchema.parse(req.query);
	const data = await listReportCosts(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		query,
	});
	sendSuccess(res, data);
}

export async function getReportCostsSummaryController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const data = await getReportCostsSummary(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
	});
	sendSuccess(res, data);
}

export async function patchReportVariantCostController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const variantId = variantIdSchema.parse(req.params.variantId);
	const input = patchReportVariantCostSchema.parse(req.body);
	const data = await patchReportVariantCost(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		variantId,
		input,
	});
	sendSuccess(res, data);
}

export async function createReportImportController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const input = createReportImportSchema.parse(req.body);
	const data = await createReportImport(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		input,
	});
	sendSuccess(res, data, 201);
}

export async function uploadReportImportFileController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const importId = importIdSchema.parse(req.params.importId);
	const headerLength = req.headers["content-length"];
	const fallbackLength = req.headers["x-upload-total-bytes"];
	const contentLength =
		typeof headerLength === "string"
			? headerLength
			: typeof fallbackLength === "string"
				? fallbackLength
				: undefined;
	const data = await ingestReportCsvStream(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		importId,
		stream: req,
		contentType: req.headers["content-type"],
		contentLength,
	});
	sendSuccess(res, data);
}

export async function getReportImportController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const importId = importIdSchema.parse(req.params.importId);
	const data = await getReportImport(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		importId,
	});
	sendSuccess(res, data);
}

export async function cancelReportImportController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const importId = importIdSchema.parse(req.params.importId);
	const data = await cancelReportImport(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		importId,
	});
	sendSuccess(res, data);
}

export async function listMissingSkusController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const importId = importIdSchema.parse(req.params.importId);
	const query = missingSkuQuerySchema.parse(req.query);
	const data = await listMissingSkuGroups(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		importId,
		query,
	});
	sendSuccess(res, data);
}

export async function updateMissingSkusController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const importId = importIdSchema.parse(req.params.importId);
	const input = missingSkuUpdateSchema.parse(req.body);
	const data = await updateMissingSkus(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		importId,
		input,
	});
	sendSuccess(res, data);
}

export async function skipMissingSkusController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const importId = importIdSchema.parse(req.params.importId);
	const data = await skipMissingSkus(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		importId,
	});
	sendSuccess(res, data);
}

export async function finalizeReportImportController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const importId = importIdSchema.parse(req.params.importId);
	const data = await enqueueReportImportFinalize(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		importId,
		enqueueJob: async (id) => {
			await boss.send(
				QUEUES.REPORT_IMPORT_FINALIZE,
				{ importId: id },
				{
					singletonKey: id,
					expireInSeconds: REPORT_FINALIZE_JOB_EXPIRE_SECONDS,
					retryLimit: 0,
				},
			);
		},
	});
	sendSuccess(res, data, 202);
}

export async function listReportFixedExpensesController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const data = await listReportFixedExpenses(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
	});
	sendSuccess(res, data);
}

export async function createReportFixedExpenseController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const input = createReportFixedExpenseSchema.parse(req.body);
	const data = await createReportFixedExpense(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		input,
	});
	sendSuccess(res, data, 201);
}

export async function updateReportFixedExpenseController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const expenseId = expenseIdSchema.parse(req.params.expenseId);
	const input = updateReportFixedExpenseSchema.parse(req.body);
	const data = await updateReportFixedExpense(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		expenseId,
		input,
	});
	sendSuccess(res, data);
}

export async function deleteReportFixedExpenseController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const expenseId = expenseIdSchema.parse(req.params.expenseId);
	await deleteReportFixedExpense(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		expenseId,
	});
	res.status(204).send();
}

export async function patchReportSummaryInputsController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const input = patchReportSummaryInputsSchema.parse(req.body);
	const data = await patchReportSummaryInputs(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		input,
	});
	sendSuccess(res, data);
}

export async function getReportSummaryController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const data = await getReportSummary(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
	});
	sendSuccess(res, data);
}

export async function completeReportController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const data = await completeReport(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
	});
	sendSuccess(res, data);
}

export async function deleteReportController(req: Request, res: Response) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	await deleteReport(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
	});
	res.status(204).send();
}

const exportFormatSchema = z.enum(["csv", "pdf"]);
const exportTokenSchema = z.string().min(10).max(200);

export async function createReportExportTicketController(
	req: Request,
	res: Response,
) {
	const workspaceId = workspaceIdSchema.parse(req.params.workspaceId);
	const reportId = reportIdSchema.parse(req.params.reportId);
	const format = exportFormatSchema.parse(req.params.format);
	const userId = res.locals.authUser.id;

	await assertReportExportable(prisma, { userId, workspaceId, reportId });

	if (format === "csv" && !hasCsvConcurrencyCapacity(userId)) {
		throw new AppError(
			429,
			"Too many exports in progress. Please try again shortly.",
			"TOO_MANY_REQUESTS",
		);
	}

	const { token } = createExportTicket({
		userId,
		workspaceId,
		reportId,
		format,
	});

	const host = req.get("host");
	const baseUrl = host ? `${req.protocol}://${host}` : env.BETTER_AUTH_URL;
	sendSuccess(res, {
		url: `${baseUrl}/api/exports/download/${encodeURIComponent(token)}`,
	});
}

export async function downloadReportExportByTokenController(
	req: Request,
	res: Response,
) {
	const token = exportTokenSchema.parse(req.params.token);
	const ticket = consumeExportTicket(token);

	if (ticket.format === "csv") {
		await streamReportCsvExport(prisma, req, res, {
			userId: ticket.userId,
			workspaceId: ticket.workspaceId,
			reportId: ticket.reportId,
		});
		return;
	}

	await exportReportPdf(prisma, res, {
		userId: ticket.userId,
		workspaceId: ticket.workspaceId,
		reportId: ticket.reportId,
	});
}

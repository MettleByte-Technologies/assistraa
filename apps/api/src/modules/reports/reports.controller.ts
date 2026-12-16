import {
	createReportImportSchema,
	createReportSchema,
	missingSkuUpdateSchema,
	reportListQuerySchema,
	reportOrdersQuerySchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { z } from "zod";
import { boss, QUEUES } from "../../jobs/boss";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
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

const workspaceIdSchema = z.uuid();
const reportIdSchema = z.uuid();
const importIdSchema = z.uuid();
const lineIdSchema = z.uuid();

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
	const data = await ingestReportCsvStream(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		reportId,
		importId,
		stream: req,
		contentType: req.headers["content-type"],
		contentLength: req.headers["content-length"],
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

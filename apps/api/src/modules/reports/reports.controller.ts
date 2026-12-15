import {
	createReportImportSchema,
	createReportSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import { ingestReportCsvStream } from "./reports.ingest";
import {
	cancelReportImport,
	createReport,
	createReportImport,
	getReport,
	getReportImport,
} from "./reports.service";

const workspaceIdSchema = z.uuid();
const reportIdSchema = z.uuid();
const importIdSchema = z.uuid();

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

import {
	bulkDeleteMarginSchema,
	bulkUpdateMarginSchema,
	marginFilterQuerySchema,
	marginListQuerySchema,
	marginVariantIdParamSchema,
	updateMarginCostsSchema,
	workspaceIdParamSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { AuthLocals } from "../../types/auth-locals";
import {
	bulkDeleteMargin,
	bulkUpdateMargin,
	copyMarginVariant,
	exportMarginCsv,
	listMarginRows,
	updateMarginCosts,
} from "./margin.service";

export async function listMarginRowsController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const query = marginListQuerySchema.parse(req.query);
	const result = await listMarginRows(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		query,
	});
	sendSuccess(res, result);
}

export async function exportMarginCsvController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const query = marginFilterQuerySchema.parse(req.query);
	const csv = await exportMarginCsv(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		query,
	});
	res.setHeader("Content-Type", "text/csv; charset=utf-8");
	res.setHeader(
		"Content-Disposition",
		'attachment; filename="margin-export.csv"',
	);
	res.send(csv);
}

export async function updateMarginCostsController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const { variantId } = marginVariantIdParamSchema.parse(req.params);
	const input = updateMarginCostsSchema.parse(req.body);
	const row = await updateMarginCosts(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		variantId,
		input,
	});
	sendSuccess(res, { row });
}

export async function bulkUpdateMarginController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const input = bulkUpdateMarginSchema.parse(req.body);
	const result = await bulkUpdateMargin(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		input,
	});
	sendSuccess(res, result);
}

export async function bulkDeleteMarginController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const input = bulkDeleteMarginSchema.parse(req.body);
	const result = await bulkDeleteMargin(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		input,
	});
	sendSuccess(res, result);
}

export async function copyMarginVariantController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const { variantId } = marginVariantIdParamSchema.parse(req.params);
	const row = await copyMarginVariant(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		variantId,
	});
	sendSuccess(res, { row }, 201);
}

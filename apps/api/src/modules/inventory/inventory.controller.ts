import {
	bulkDeleteInventorySchema,
	bulkUpdateInventorySchema,
	inventoryFilterQuerySchema,
	inventoryListQuerySchema,
	inventoryVariantIdParamSchema,
	updateInventorySchema,
	workspaceIdParamSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { AuthLocals } from "../../types/auth-locals";
import {
	bulkDeleteInventory,
	bulkUpdateInventory,
	exportInventoryCsv,
	listInventoryRows,
	updateInventoryStock,
} from "./inventory.service";

export async function listInventoryRowsController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const query = inventoryListQuerySchema.parse(req.query);
	const result = await listInventoryRows(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		query,
	});
	sendSuccess(res, result);
}

export async function exportInventoryCsvController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const query = inventoryFilterQuerySchema.parse(req.query);
	const csv = await exportInventoryCsv(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		query,
	});
	res.setHeader("Content-Type", "text/csv; charset=utf-8");
	res.setHeader(
		"Content-Disposition",
		'attachment; filename="inventory-export.csv"',
	);
	res.send(csv);
}

export async function updateInventoryStockController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const { variantId } = inventoryVariantIdParamSchema.parse(req.params);
	const input = updateInventorySchema.parse(req.body);
	const row = await updateInventoryStock(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		variantId,
		input,
	});
	sendSuccess(res, { row });
}

export async function bulkUpdateInventoryController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const input = bulkUpdateInventorySchema.parse(req.body);
	const result = await bulkUpdateInventory(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		input,
	});
	sendSuccess(res, result);
}

export async function bulkDeleteInventoryController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const input = bulkDeleteInventorySchema.parse(req.body);
	const result = await bulkDeleteInventory(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		input,
	});
	sendSuccess(res, result);
}

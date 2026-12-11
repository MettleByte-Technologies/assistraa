import {
	createWarehouseSchema,
	updateWarehouseSchema,
	warehouseIdParamSchema,
	warehouseListQuerySchema,
	workspaceIdParamSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { AuthLocals } from "../../types/auth-locals";
import {
	createWarehouse,
	deleteWarehouse,
	getWarehouse,
	listWarehouses,
	updateWarehouse,
} from "./warehouses.service";

export async function listWarehousesController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const query = warehouseListQuerySchema.parse(req.query);
	const result = await listWarehouses(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		query,
	});
	sendSuccess(res, result);
}

export async function getWarehouseController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const { id } = warehouseIdParamSchema.parse(req.params);
	const warehouse = await getWarehouse(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		id,
	});
	sendSuccess(res, { warehouse });
}

export async function createWarehouseController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const input = createWarehouseSchema.parse(req.body);
	const warehouse = await createWarehouse(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		input,
	});
	sendSuccess(res, { warehouse }, 201);
}

export async function updateWarehouseController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const { id } = warehouseIdParamSchema.parse(req.params);
	const input = updateWarehouseSchema.parse(req.body);
	const warehouse = await updateWarehouse(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		id,
		input,
	});
	sendSuccess(res, { warehouse });
}

export async function deleteWarehouseController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const { id } = warehouseIdParamSchema.parse(req.params);
	const result = await deleteWarehouse(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		id,
	});
	sendSuccess(res, result);
}

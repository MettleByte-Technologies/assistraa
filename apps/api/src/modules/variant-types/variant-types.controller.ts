import {
	createLookupSchema,
	lookupListQuerySchema,
	workspaceIdParamSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { AuthLocals } from "../../types/auth-locals";
import { createVariantType, listVariantTypes } from "./variant-types.service";

export async function listVariantTypesController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const query = lookupListQuerySchema.parse(req.query);
	const items = await listVariantTypes(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		query,
	});
	sendSuccess(res, { items });
}

export async function createVariantTypeController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const input = createLookupSchema.parse(req.body);
	const item = await createVariantType(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		input,
	});
	sendSuccess(res, { item }, 201);
}

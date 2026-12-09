import {
	acceptInvitationSchema,
	createWorkspaceSchema,
	inviteMemberSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { AppError } from "../../lib/app-error";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { AuthLocals } from "../../types/auth-locals";
import {
	acceptWorkspaceInvitation,
	createWorkspace,
	createWorkspaceInvitation,
	listUserWorkspaces,
	listWorkspaceMembers,
} from "./workspaces.service";

export async function listWorkspacesController(
	_req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const workspaces = await listUserWorkspaces(prisma, res.locals.authUser.id);
	sendSuccess(res, { workspaces });
}

export async function createWorkspaceController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const input = createWorkspaceSchema.parse(req.body);
	const workspace = await createWorkspace(prisma, {
		userId: res.locals.authUser.id,
		authSessionId: res.locals.authSession.id,
		input,
	});
	sendSuccess(res, { workspace }, 201);
}

export async function listMembersController(
	_req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	if (!res.locals.workspaceContext) {
		throw new AppError(400, "Workspace context is required");
	}
	const members = await listWorkspaceMembers(prisma, {
		userId: res.locals.authUser.id,
		workspaceContext: res.locals.workspaceContext,
	});
	sendSuccess(res, { members });
}

export async function createInvitationController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	if (!res.locals.workspaceContext) {
		throw new AppError(400, "Workspace context is required");
	}
	const input = inviteMemberSchema.parse(req.body);
	const result = await createWorkspaceInvitation(prisma, {
		userId: res.locals.authUser.id,
		workspaceContext: res.locals.workspaceContext,
		input,
	});
	sendSuccess(res, result, 201);
}

export async function acceptInvitationController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const input = acceptInvitationSchema.parse(req.body);
	const result = await acceptWorkspaceInvitation(prisma, {
		authUser: res.locals.authUser,
		authSessionId: res.locals.authSession.id,
		input,
	});
	sendSuccess(res, result);
}

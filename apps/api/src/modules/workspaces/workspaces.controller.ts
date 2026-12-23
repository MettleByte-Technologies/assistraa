import {
	createWorkspaceSchema,
	inviteMemberSchema,
	updateWorkspaceSchema,
	workspaceIdParamSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { bumpSessionCacheVersion } from "../../lib/auth";
import { defaultMailer } from "../../lib/email";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { AuthLocals } from "../../types/auth-locals";
import { createWorkspaceInvitation } from "../invitations/invitations.service";
import {
	createWorkspace,
	deleteWorkspace,
	getWorkspaceById,
	listUserWorkspaces,
	listWorkspaceMembers,
	switchActiveWorkspace,
	updateWorkspace,
} from "./workspaces.service";

export async function listWorkspacesController(
	_req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const result = await listUserWorkspaces(prisma, res.locals.authUser.id);
	sendSuccess(res, result);
}

export async function getWorkspaceController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const workspace = await getWorkspaceById(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
	});
	sendSuccess(res, { workspace });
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
	bumpSessionCacheVersion(res.locals.authUser.id);
	sendSuccess(res, { workspace }, 201);
}

export async function updateWorkspaceController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const input = updateWorkspaceSchema.parse(req.body);
	const workspace = await updateWorkspace(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
		input,
	});
	sendSuccess(res, { workspace });
}

export async function deleteWorkspaceController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const result = await deleteWorkspace(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
	});
	sendSuccess(res, result);
}

export async function switchWorkspaceController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const result = await switchActiveWorkspace(prisma, {
		userId: res.locals.authUser.id,
		authSessionId: res.locals.authSession.id,
		workspaceId,
	});
	bumpSessionCacheVersion(res.locals.authUser.id);
	sendSuccess(res, result);
}

export async function listMembersController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const members = await listWorkspaceMembers(prisma, {
		userId: res.locals.authUser.id,
		workspaceId,
	});
	sendSuccess(res, { members });
}

export async function createInvitationController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId } = workspaceIdParamSchema.parse(req.params);
	const input = inviteMemberSchema.parse(req.body);
	const result = await createWorkspaceInvitation(
		{ db: prisma, mailer: defaultMailer },
		{
			userId: res.locals.authUser.id,
			workspaceId,
			input,
		},
	);
	sendSuccess(res, result, 201);
}

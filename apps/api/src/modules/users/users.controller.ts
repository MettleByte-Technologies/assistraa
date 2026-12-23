import {
	listUsersQuerySchema,
	updateOrgUserSchema,
	userIdParamSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { bumpSessionCacheVersion } from "../../lib/auth";
import { defaultMailer } from "../../lib/email";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { AuthLocals } from "../../types/auth-locals";
import {
	completeOnboarding,
	getCurrentUser,
	listWorkspaceUsers,
	removeOrgUser,
	updateOrgUser,
} from "./users.service";

export async function getMeController(
	_req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const user = await getCurrentUser(
		prisma,
		res.locals.authUser.id,
		res.locals.authSession.activeWorkspaceId,
	);
	sendSuccess(res, { user });
}

export async function onboardingController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const result = await completeOnboarding(
		{ db: prisma, mailer: defaultMailer },
		{
			authUser: res.locals.authUser,
			authSessionId: res.locals.authSession.id,
			rawInput: req.body,
		},
	);
	bumpSessionCacheVersion(res.locals.authUser.id);
	sendSuccess(res, result, 201);
}

export async function listUsersController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { workspaceId, ...listOptions } = listUsersQuerySchema.parse(req.query);
	const result = await listWorkspaceUsers(prisma, {
		userId: res.locals.authUser.id,
		activeWorkspaceId: res.locals.authSession.activeWorkspaceId,
		workspaceId,
		...listOptions,
	});
	sendSuccess(res, result);
}

export async function updateUserController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { userId: targetUserId } = userIdParamSchema.parse(req.params);
	const input = updateOrgUserSchema.parse(req.body);
	const result = await updateOrgUser(prisma, {
		actorUserId: res.locals.authUser.id,
		targetUserId,
		input,
	});
	sendSuccess(res, result);
}

export async function deleteUserController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { userId: targetUserId } = userIdParamSchema.parse(req.params);
	const result = await removeOrgUser(prisma, {
		actorUserId: res.locals.authUser.id,
		targetUserId,
	});
	sendSuccess(res, result);
}

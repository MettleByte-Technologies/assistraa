import {
	createInvitationsSchema,
	invitationIdParamSchema,
	lookupInvitationSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { defaultMailer } from "../../lib/email";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { AuthLocals } from "../../types/auth-locals";
import {
	createBatchWorkspaceInvitations,
	lookupInvitationByToken,
	resendInvitationById,
	revokeInvitationById,
} from "./invitations.service";

export async function createInvitationsController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const input = createInvitationsSchema.parse(req.body);
	const result = await createBatchWorkspaceInvitations(
		{ db: prisma, mailer: defaultMailer },
		{
			userId: res.locals.authUser.id,
			input,
		},
	);
	sendSuccess(res, result, 201);
}

export async function resendInvitationByIdController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { invitationId } = invitationIdParamSchema.parse(req.params);
	const result = await resendInvitationById(
		{ db: prisma, mailer: defaultMailer },
		{
			actorUserId: res.locals.authUser.id,
			invitationId,
		},
	);
	sendSuccess(res, result);
}

export async function revokeInvitationByIdController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const { invitationId } = invitationIdParamSchema.parse(req.params);
	const result = await revokeInvitationById(prisma, {
		actorUserId: res.locals.authUser.id,
		invitationId,
	});
	sendSuccess(res, result);
}

export async function lookupInvitationController(
	req: Request,
	res: Response,
): Promise<void> {
	const { token } = lookupInvitationSchema.parse(req.body);
	const invitation = await lookupInvitationByToken(prisma, token);
	sendSuccess(res, { invitation });
}

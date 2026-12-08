import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";
import type { Role } from "../generated/prisma/enums";
import { AppError } from "../lib/app-error";
import { auth } from "../lib/auth";
import { buildRootInvitePath } from "../lib/policy";
import { prisma } from "../lib/prisma";
import type { AuthLocals } from "../types/auth-locals";

export async function requireAuth(
	req: Request,
	res: Response<unknown, AuthLocals>,
	next: NextFunction,
): Promise<void> {
	const sessionData = await auth.api.getSession({
		headers: fromNodeHeaders(req.headers),
	});

	if (!sessionData) {
		throw new AppError(401, "Unauthorized");
	}

	res.locals.authUser = {
		id: sessionData.user.id,
		email: sessionData.user.email,
		name: sessionData.user.name,
		emailVerified: Boolean(sessionData.user.emailVerified),
	};

	const sessionRecord = sessionData.session as {
		id: string;
		activeOrganizationId?: string | null;
		activeWorkspaceId?: string | null;
	};

	res.locals.authSession = {
		id: sessionRecord.id,
		activeOrganizationId: sessionRecord.activeOrganizationId ?? null,
		activeWorkspaceId: sessionRecord.activeWorkspaceId ?? null,
	};

	next();
}

export function requireWorkspaceRole(...allowedRoles: Role[]) {
	return async (
		req: Request,
		res: Response<unknown, AuthLocals>,
		next: NextFunction,
	): Promise<void> => {
		const { authUser, authSession } = res.locals;
		if (!authUser) {
			throw new AppError(401, "Unauthorized");
		}

		const rawWorkspaceId =
			req.params.workspaceId ??
			req.header("x-workspace-id") ??
			authSession.activeWorkspaceId;

		const workspaceId = Array.isArray(rawWorkspaceId)
			? rawWorkspaceId[0]
			: rawWorkspaceId;

		if (!workspaceId) {
			throw new AppError(400, "Workspace ID is required");
		}

		const [membership, profile] = await Promise.all([
			prisma.workspaceMember.findUnique({
				where: {
					workspaceId_userId: {
						workspaceId,
						userId: authUser.id,
					},
				},
			}),
			prisma.profile.findUnique({
				where: { userId: authUser.id },
				select: { invitePath: true },
			}),
		]);

		if (!membership) {
			throw new AppError(403, "Forbidden: not a workspace member");
		}

		if (allowedRoles.length > 0 && !allowedRoles.includes(membership.role)) {
			throw new AppError(403, "Forbidden: insufficient role");
		}

		res.locals.workspaceContext = {
			workspaceId,
			role: membership.role,
			invitePath: profile?.invitePath ?? buildRootInvitePath(authUser.id),
		};

		next();
	};
}

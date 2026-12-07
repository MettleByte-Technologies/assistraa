import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";
import type { Role } from "../generated/prisma/enums";
import { auth } from "../lib/auth";
import { prisma } from "../lib/prisma";

export interface AuthenticatedRequest extends Request {
	authUser: {
		id: string;
		email: string;
		name: string;
	};
	authSession: {
		id: string;
		activeOrganizationId: string | null;
		activeWorkspaceId: string | null;
	};
	workspaceContext?: {
		workspaceId: string;
		role: Role;
		invitePath: string;
	};
}

export async function requireAuth(
	req: Request,
	res: Response,
	next: NextFunction,
): Promise<void> {
	const sessionData = await auth.api.getSession({
		headers: fromNodeHeaders(req.headers),
	});

	if (!sessionData) {
		res.status(401).json({ error: "Unauthorized" });
		return;
	}

	const authReq = req as AuthenticatedRequest;
	authReq.authUser = {
		id: sessionData.user.id,
		email: sessionData.user.email,
		name: sessionData.user.name,
	};
	authReq.authSession = {
		id: sessionData.session.id,
		activeOrganizationId:
			(sessionData.session as { activeOrganizationId?: string | null })
				.activeOrganizationId ?? null,
		activeWorkspaceId:
			(sessionData.session as { activeWorkspaceId?: string | null })
				.activeWorkspaceId ?? null,
	};

	next();
}

export function requireWorkspaceRole(...allowedRoles: Role[]) {
	return async (
		req: Request,
		res: Response,
		next: NextFunction,
	): Promise<void> => {
		const authReq = req as AuthenticatedRequest;
		if (!authReq.authUser) {
			res.status(401).json({ error: "Unauthorized" });
			return;
		}

		const rawWorkspaceId =
			req.params.workspaceId ??
			req.header("x-workspace-id") ??
			authReq.authSession.activeWorkspaceId;

		const workspaceId = Array.isArray(rawWorkspaceId)
			? rawWorkspaceId[0]
			: rawWorkspaceId;

		if (!workspaceId) {
			res.status(400).json({ error: "Workspace ID is required" });
			return;
		}

		const [membership, profile] = await Promise.all([
			prisma.workspaceMember.findUnique({
				where: {
					workspaceId_userId: {
						workspaceId,
						userId: authReq.authUser.id,
					},
				},
			}),
			prisma.profile.findUnique({
				where: { userId: authReq.authUser.id },
				select: { invitePath: true },
			}),
		]);

		if (!membership) {
			res.status(403).json({ error: "Forbidden: not a workspace member" });
			return;
		}

		if (allowedRoles.length > 0 && !allowedRoles.includes(membership.role)) {
			res.status(403).json({ error: "Forbidden: insufficient role" });
			return;
		}

		authReq.workspaceContext = {
			workspaceId,
			role: membership.role,
			invitePath: profile?.invitePath ?? `/${authReq.authUser.id}/`,
		};

		next();
	};
}

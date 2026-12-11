import type { Role } from "@workspace/shared";
import type { PrismaClient } from "../generated/prisma/client";
import { AppError } from "./app-error";
import { type Actor, visibleWorkspacesWhere } from "./policy";

export async function loadActor(
	db: PrismaClient,
	userId: string,
): Promise<Actor> {
	const profile = await db.profile.findUnique({
		where: { userId },
		select: {
			accountType: true,
			orgId: true,
		},
	});

	if (!profile) {
		throw new AppError(400, "Complete onboarding first");
	}

	if (!profile.orgId) {
		return {
			userId,
			role: "SUPER_ADMIN",
			accountType: profile.accountType,
			orgId: null,
		};
	}

	const member = await db.member.findUnique({
		where: {
			userId_orgId: {
				userId,
				orgId: profile.orgId,
			},
		},
		select: { role: true },
	});

	if (!member) {
		throw new AppError(403, "Not a member of this organization");
	}

	return {
		userId,
		role: member.role,
		accountType: profile.accountType,
		orgId: profile.orgId,
	};
}

/**
 * Single role resolver for workspace-scoped checks:
 * - Org workspace (orgId !== null): Member.role when actor belongs to that org.
 * - Individual workspace (orgId === null): SUPER_ADMIN for owner; WorkspaceMember.role for guest.
 */
export async function resolveWorkspaceRole(
	db: PrismaClient,
	actor: Actor,
	workspace: { id: string; orgId: string | null; createdById: string },
): Promise<Role | null> {
	if (workspace.orgId !== null) {
		return actor.orgId === workspace.orgId ? actor.role : null;
	}

	if (workspace.createdById === actor.userId) {
		return "SUPER_ADMIN";
	}

	const membership = await db.workspaceMember.findUnique({
		where: {
			workspaceId_userId: {
				workspaceId: workspace.id,
				userId: actor.userId,
			},
		},
		select: { role: true },
	});

	return membership?.role ?? null;
}

/**
 * Returns the workspace if visible to the actor (non-deleted),
 * otherwise throws AppError(404) to hide inaccessible workspaces.
 */
export async function getAccessibleWorkspace(
	db: PrismaClient,
	actor: Actor,
	workspaceId: string,
) {
	const workspace = await db.workspace.findFirst({
		where: {
			AND: [{ id: workspaceId }, visibleWorkspacesWhere(actor)],
		},
	});

	if (!workspace) {
		throw new AppError(404, "Workspace not found");
	}

	return workspace;
}

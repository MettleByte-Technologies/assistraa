import type {
	CreateWorkspaceInput,
	UpdateWorkspaceInput,
} from "@workspace/shared";
import type { PrismaClient } from "../../generated/prisma/client";
import { loadActor, resolveWorkspaceRole } from "../../lib/actor";
import { AppError } from "../../lib/app-error";
import {
	assertCan,
	can,
	invitableRoles,
	visibleProfilesWhere,
	visibleWorkspacesWhere,
} from "../../lib/policy";

export async function listUserWorkspaces(db: PrismaClient, userId: string) {
	const actor = await loadActor(db, userId);

	const workspaces = await db.workspace.findMany({
		where: visibleWorkspacesWhere(actor),
		include: {
			_count: {
				select: { members: true },
			},
		},
		orderBy: { createdAt: "asc" },
	});

	const mappedWorkspaces = await Promise.all(
		workspaces.map(async ({ _count, ...workspace }) => {
			const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);
			return {
				...workspace,
				role: resolvedRole ?? actor.role,
				memberCount: _count.members,
				permissions: {
					canEdit: can(actor, "workspace:edit", {
						workspaceOwnerId: workspace.createdById,
						workspaceIsPersonal: workspace.isPersonal,
						workspaceOrgId: workspace.orgId,
						resolvedRole,
					}),
					canDelete: can(actor, "workspace:delete", {
						workspaceOwnerId: workspace.createdById,
						workspaceIsPersonal: workspace.isPersonal,
						workspaceOrgId: workspace.orgId,
						resolvedRole,
					}),
				},
			};
		}),
	);

	return {
		workspaces: mappedWorkspaces,
		canCreateWorkspace: can(actor, "workspace:create"),
		invitableRoles: invitableRoles(actor),
	};
}

export async function getWorkspaceById(
	db: PrismaClient,
	params: { userId: string; workspaceId: string },
) {
	const actor = await loadActor(db, params.userId);

	const workspace = await db.workspace.findFirst({
		where: {
			AND: [{ id: params.workspaceId }, visibleWorkspacesWhere(actor)],
		},
	});

	if (!workspace) {
		throw new AppError(404, "Workspace not found");
	}

	const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);

	return {
		...workspace,
		role: resolvedRole ?? actor.role,
	};
}

export async function switchActiveWorkspace(
	db: PrismaClient,
	params: {
		userId: string;
		authSessionId: string;
		workspaceId: string;
	},
) {
	const actor = await loadActor(db, params.userId);

	const workspace = await db.workspace.findFirst({
		where: {
			AND: [{ id: params.workspaceId }, visibleWorkspacesWhere(actor)],
		},
		select: { id: true },
	});

	if (!workspace) {
		throw new AppError(404, "Workspace not found");
	}

	await db.session.update({
		where: { id: params.authSessionId },
		data: { activeWorkspaceId: workspace.id },
	});

	return { activeWorkspaceId: workspace.id };
}

export async function createWorkspace(
	db: PrismaClient,
	params: {
		userId: string;
		authSessionId: string;
		input: CreateWorkspaceInput;
	},
) {
	const { userId, authSessionId, input } = params;
	const actor = await loadActor(db, userId);

	assertCan(actor, "workspace:create");

	return db.$transaction(async (tx) => {
		const created = await tx.workspace.create({
			data: {
				name: input.name,
				orgId: actor.orgId,
				createdById: userId,
				isPersonal: false,
			},
		});

		await tx.workspaceMember.create({
			data: {
				workspaceId: created.id,
				userId,
			},
		});

		await tx.session.update({
			where: { id: authSessionId },
			data: { activeWorkspaceId: created.id },
		});

		return created;
	});
}

export async function updateWorkspace(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		input: UpdateWorkspaceInput;
	},
) {
	const actor = await loadActor(db, params.userId);

	const workspace = await db.workspace.findFirst({
		where: {
			AND: [{ id: params.workspaceId }, visibleWorkspacesWhere(actor)],
		},
	});

	if (!workspace) {
		throw new AppError(404, "Workspace not found");
	}

	const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);

	assertCan(actor, "workspace:edit", {
		workspaceOwnerId: workspace.createdById,
		workspaceIsPersonal: workspace.isPersonal,
		workspaceOrgId: workspace.orgId,
		resolvedRole,
	});

	return db.workspace.update({
		where: { id: workspace.id },
		data: { name: params.input.name },
	});
}

export async function deleteWorkspace(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
	},
) {
	const actor = await loadActor(db, params.userId);

	const workspace = await db.workspace.findFirst({
		where: {
			AND: [{ id: params.workspaceId }, visibleWorkspacesWhere(actor)],
		},
	});

	if (!workspace) {
		throw new AppError(404, "Workspace not found");
	}

	const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);

	assertCan(actor, "workspace:delete", {
		workspaceOwnerId: workspace.createdById,
		workspaceIsPersonal: workspace.isPersonal,
		workspaceOrgId: workspace.orgId,
		resolvedRole,
	});

	return db.$transaction(async (tx) => {
		const deleted = await tx.workspace.update({
			where: { id: workspace.id },
			data: { deletedAt: new Date() },
		});

		const affectedSessions = await tx.session.findMany({
			where: { activeWorkspaceId: workspace.id },
			select: { userId: true },
		});

		const distinctUserIds = [
			...new Set(affectedSessions.map((session) => session.userId)),
		];

		for (const affectedUserId of distinctUserIds) {
			const fallbackWorkspace = await tx.workspace.findFirst({
				where: {
					deletedAt: null,
					id: { not: workspace.id },
					members: { some: { userId: affectedUserId } },
				},
				orderBy: [{ isPersonal: "desc" }, { createdAt: "asc" }],
				select: { id: true },
			});

			await tx.session.updateMany({
				where: {
					userId: affectedUserId,
					activeWorkspaceId: workspace.id,
				},
				data: {
					activeWorkspaceId: fallbackWorkspace?.id ?? null,
				},
			});
		}

		return {
			deleted: true,
			id: deleted.id,
			deletedAt: deleted.deletedAt,
		};
	});
}

export async function listWorkspaceMembers(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
	},
) {
	const actor = await loadActor(db, params.userId);

	const workspace = await db.workspace.findFirst({
		where: {
			AND: [{ id: params.workspaceId }, visibleWorkspacesWhere(actor)],
		},
		select: { id: true, orgId: true, createdById: true },
	});

	if (!workspace) {
		throw new AppError(404, "Workspace not found");
	}

	const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);
	assertCan(actor, "workspace:view-members", { resolvedRole });

	return db.workspaceMember.findMany({
		where: {
			workspaceId: workspace.id,
			user: {
				profile: visibleProfilesWhere(actor),
			},
		},
		include: {
			user: {
				select: {
					id: true,
					email: true,
					name: true,
					profile: true,
				},
			},
		},
		orderBy: { createdAt: "asc" },
	});
}

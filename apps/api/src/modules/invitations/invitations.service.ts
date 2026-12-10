import { createHash, randomBytes } from "node:crypto";
import type {
	CreateInvitationsInput,
	InviteMemberInput,
	Role,
} from "@workspace/shared";
import { env } from "../../config/env";
import type { PrismaClient } from "../../generated/prisma/client";
import { loadActor, resolveWorkspaceRole } from "../../lib/actor";
import { AppError } from "../../lib/app-error";
import type { Mailer } from "../../lib/email";
import { assertCan, visibleWorkspacesWhere } from "../../lib/policy";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const INVITE_HOURLY_LIMIT = 20;

export function hashInviteToken(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

export interface InvitationsServiceDeps {
	db: PrismaClient;
	mailer: Pick<Mailer, "sendWorkspaceInvitationEmail">;
}

export async function createWorkspaceInvitation(
	deps: InvitationsServiceDeps,
	params: {
		userId: string;
		workspaceId: string;
		input: InviteMemberInput;
	},
) {
	const result = await createBatchWorkspaceInvitations(deps, {
		userId: params.userId,
		input: {
			email: params.input.email,
			role: params.input.role,
			workspaceIds: [params.workspaceId],
		},
	});
	return {
		invitation: result.invitation,
		token: result.token,
	};
}

export async function createBatchWorkspaceInvitations(
	deps: InvitationsServiceDeps,
	params: {
		userId: string;
		input: CreateInvitationsInput;
	},
) {
	const { db, mailer } = deps;
	const actor = await loadActor(db, params.userId);
	const targetRole = params.input.role as Role;
	const normalizedEmail = params.input.email.trim().toLowerCase();

	const existingUser = await db.user.findUnique({
		where: { email: normalizedEmail },
		select: { id: true },
	});
	if (existingUser) {
		throw new AppError(
			409,
			"A user with this email already has an Assistra account.",
		);
	}

	const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
	const recentCount = await db.invitation.count({
		where: {
			invitedById: params.userId,
			createdAt: { gte: oneHourAgo },
		},
	});
	if (recentCount >= INVITE_HOURLY_LIMIT) {
		throw new AppError(
			429,
			"Too many invitations sent. Please try again in an hour.",
		);
	}

	const uniqueWorkspaceIds = [...new Set(params.input.workspaceIds)];
	const workspaces = await db.workspace.findMany({
		where: {
			AND: [{ id: { in: uniqueWorkspaceIds } }, visibleWorkspacesWhere(actor)],
		},
		select: {
			id: true,
			name: true,
			orgId: true,
			createdById: true,
			isPersonal: true,
		},
	});

	if (workspaces.length !== uniqueWorkspaceIds.length) {
		throw new AppError(404, "Workspace not found");
	}

	if (
		actor.accountType === "ORGANIZATION" &&
		workspaces.some((ws) => ws.isPersonal)
	) {
		throw new AppError(400, "Cannot invite members to a personal workspace");
	}

	for (const ws of workspaces) {
		const resolvedRole = await resolveWorkspaceRole(db, actor, ws);
		assertCan(actor, "member:invite", {
			newRole: targetRole,
			workspaceOrgId: ws.orgId,
			workspaceOwnerId: ws.createdById,
			resolvedRole,
		});
	}

	const invitationType =
		actor.accountType === "ORGANIZATION" ? "ORG_MEMBER" : "WORKSPACE_GUEST";
	const rawToken = randomBytes(32).toString("hex");
	const tokenHash = hashInviteToken(rawToken);
	const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

	const invitation = await db.$transaction(async (tx) => {
		await tx.invitation.updateMany({
			where: {
				email: normalizedEmail,
				status: "PENDING",
			},
			data: {
				status: "REVOKED",
				revokedAt: new Date(),
			},
		});

		const created = await tx.invitation.create({
			data: {
				email: normalizedEmail,
				type: invitationType,
				status: "PENDING",
				role: targetRole,
				orgId: actor.orgId,
				invitedById: params.userId,
				tokenHash,
				expiresAt,
				workspaces: {
					create: workspaces.map((ws) => ({
						workspaceId: ws.id,
					})),
				},
			},
			select: {
				id: true,
				email: true,
				type: true,
				status: true,
				role: true,
				orgId: true,
				expiresAt: true,
			},
		});

		return created;
	});

	const inviterUser = await db.user.findUnique({
		where: { id: params.userId },
		select: { name: true },
	});

	const baseUrl = env.APP_URL.replace(/\/+$/, "");
	const actionUrl = `${baseUrl}/signup?invite=${encodeURIComponent(rawToken)}`;

	void mailer.sendWorkspaceInvitationEmail(normalizedEmail, {
		inviterName: inviterUser?.name ?? "A teammate",
		workspaceName: workspaces.map((ws) => ws.name).join(", "),
		role: targetRole,
		actionUrl,
	});

	return {
		invitation: {
			...invitation,
			workspaceIds: uniqueWorkspaceIds,
		},
		token: rawToken,
	};
}

export async function resendInvitationById(
	deps: InvitationsServiceDeps,
	params: {
		actorUserId: string;
		invitationId: string;
	},
) {
	const { db, mailer } = deps;
	const actor = await loadActor(db, params.actorUserId);

	const invitation = await db.invitation.findFirst({
		where: {
			id: params.invitationId,
			...(actor.orgId ? { orgId: actor.orgId } : { invitedById: actor.userId }),
		},
		include: {
			workspaces: {
				include: {
					workspace: { select: { id: true, name: true, deletedAt: true } },
				},
			},
		},
	});

	if (!invitation) {
		throw new AppError(404, "Invitation not found");
	}

	assertCan(actor, "invitation:manage", {
		invitedById: invitation.invitedById,
	});

	if (invitation.status !== "PENDING") {
		throw new AppError(409, "Only pending invitations can be resent");
	}

	const rawToken = randomBytes(32).toString("hex");
	const tokenHash = hashInviteToken(rawToken);
	const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

	const [updated, inviterUser] = await Promise.all([
		db.invitation.update({
			where: { id: invitation.id },
			data: { tokenHash, expiresAt },
			select: {
				id: true,
				email: true,
				role: true,
				status: true,
				expiresAt: true,
			},
		}),
		db.user.findUnique({
			where: { id: params.actorUserId },
			select: { name: true },
		}),
	]);

	const activeWorkspaceNames = invitation.workspaces
		.filter((iw) => iw.workspace.deletedAt === null)
		.map((iw) => iw.workspace.name)
		.join(", ");

	const baseUrl = env.APP_URL.replace(/\/+$/, "");
	const actionUrl = `${baseUrl}/signup?invite=${encodeURIComponent(rawToken)}`;

	void mailer.sendWorkspaceInvitationEmail(invitation.email, {
		inviterName: inviterUser?.name ?? "A teammate",
		workspaceName: activeWorkspaceNames || "Workspace",
		role: invitation.role,
		actionUrl,
	});

	return { resent: true, invitation: updated, token: rawToken };
}

export async function revokeInvitationById(
	db: PrismaClient,
	params: {
		actorUserId: string;
		invitationId: string;
	},
) {
	const actor = await loadActor(db, params.actorUserId);

	const invitation = await db.invitation.findFirst({
		where: {
			id: params.invitationId,
			...(actor.orgId ? { orgId: actor.orgId } : { invitedById: actor.userId }),
		},
		select: {
			id: true,
			invitedById: true,
			status: true,
		},
	});

	if (!invitation) {
		throw new AppError(404, "Invitation not found");
	}

	assertCan(actor, "invitation:manage", {
		invitedById: invitation.invitedById,
	});

	if (invitation.status === "ACCEPTED") {
		throw new AppError(409, "Invitation already accepted");
	}

	if (invitation.status === "REVOKED") {
		throw new AppError(409, "Invitation already revoked");
	}

	await db.invitation.update({
		where: { id: invitation.id },
		data: {
			status: "REVOKED",
			revokedAt: new Date(),
		},
	});

	return { revoked: true, id: invitation.id, status: "REVOKED" as const };
}

export async function lookupInvitationByToken(db: PrismaClient, token: string) {
	const tokenHash = hashInviteToken(token);
	const invitation = await db.invitation.findUnique({
		where: { tokenHash },
		select: {
			email: true,
			role: true,
			status: true,
			expiresAt: true,
			acceptedAt: true,
			revokedAt: true,
			invitedBy: { select: { name: true } },
			org: { select: { name: true } },
		},
	});

	if (
		!invitation ||
		invitation.status !== "PENDING" ||
		invitation.expiresAt <= new Date() ||
		invitation.acceptedAt !== null ||
		invitation.revokedAt !== null
	) {
		throw new AppError(400, "Invalid or expired invitation");
	}

	return {
		email: invitation.email,
		inviterName: invitation.invitedBy.name,
		organizationName: invitation.org?.name ?? null,
		role: invitation.role,
	};
}

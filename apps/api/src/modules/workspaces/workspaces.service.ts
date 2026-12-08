import { createHash, randomBytes } from "node:crypto";
import type {
	AcceptInvitationInput,
	CreateWorkspaceInput,
	InviteMemberInput,
} from "@workspace/shared";
import type { PrismaClient } from "../../generated/prisma/client";
import type { Role } from "../../generated/prisma/enums";
import { AppError } from "../../lib/app-error";
import {
	buildChildInvitePath,
	buildRootInvitePath,
	can,
	getVisibleProfileFilter,
} from "../../lib/policy";
import type { AuthUser, WorkspaceContext } from "../../types/auth-locals";

function hashToken(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

export async function listUserWorkspaces(db: PrismaClient, userId: string) {
	const memberships = await db.workspaceMember.findMany({
		where: { userId },
		include: {
			workspace: true,
		},
		orderBy: { createdAt: "asc" },
	});

	return memberships.map((m) => ({
		...m.workspace,
		role: m.role,
	}));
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

	const profile = await db.profile.findUnique({
		where: { userId },
	});

	if (!profile) {
		throw new AppError(400, "Complete onboarding first");
	}

	if (profile.accountType === "INDIVIDUAL") {
		throw new AppError(
			403,
			"Individual accounts are limited to their personal workspace",
		);
	}

	const superAdminMembership = await db.workspaceMember.findFirst({
		where: {
			userId,
			role: "SUPER_ADMIN",
			workspace: { orgId: profile.orgId },
		},
	});

	if (
		!superAdminMembership ||
		!can(superAdminMembership.role, "workspace:create")
	) {
		throw new AppError(
			403,
			"Only organization SUPER_ADMIN can create workspaces",
		);
	}

	return db.$transaction(async (tx) => {
		const created = await tx.workspace.create({
			data: {
				name: input.name,
				orgId: profile.orgId,
				createdById: userId,
				isPersonal: false,
			},
		});

		await tx.workspaceMember.create({
			data: {
				workspaceId: created.id,
				userId,
				role: "SUPER_ADMIN",
			},
		});

		await tx.session.update({
			where: { id: authSessionId },
			data: { activeWorkspaceId: created.id },
		});

		return created;
	});
}

export async function listWorkspaceMembers(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceContext: WorkspaceContext;
	},
) {
	const { workspaceId, role, invitePath } = params.workspaceContext;
	const profileFilter = getVisibleProfileFilter(
		role,
		params.userId,
		invitePath,
	);

	return db.workspaceMember.findMany({
		where: {
			workspaceId,
			user: {
				profile: profileFilter,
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

export async function createWorkspaceInvitation(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceContext: WorkspaceContext;
		input: InviteMemberInput;
	},
) {
	const { workspaceId, role: inviterRole } = params.workspaceContext;
	const { email, role: targetRole } = params.input;

	if (!can(inviterRole, "workspace:invite", targetRole as Role)) {
		throw new AppError(
			403,
			`Role ${inviterRole} is not permitted to invite ${targetRole}`,
		);
	}

	const workspace = await db.workspace.findUnique({
		where: { id: workspaceId },
		select: { id: true, orgId: true, isPersonal: true },
	});

	if (!workspace || workspace.isPersonal) {
		throw new AppError(400, "Cannot invite members to a personal workspace");
	}

	const rawToken = randomBytes(32).toString("hex");
	const tokenHash = hashToken(rawToken);
	const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

	const invitation = await db.invitation.create({
		data: {
			email: email.toLowerCase(),
			role: targetRole as Role,
			workspaceId: workspace.id,
			orgId: workspace.orgId,
			invitedById: params.userId,
			tokenHash,
			expiresAt,
		},
	});

	return {
		invitation: {
			id: invitation.id,
			email: invitation.email,
			role: invitation.role,
			workspaceId: invitation.workspaceId,
			expiresAt: invitation.expiresAt,
		},
		token: rawToken,
	};
}

export async function acceptWorkspaceInvitation(
	db: PrismaClient,
	params: {
		authUser: AuthUser;
		authSessionId: string;
		input: AcceptInvitationInput;
	},
) {
	const { authUser, authSessionId, input } = params;
	const tokenHash = hashToken(input.token);

	const invitation = await db.invitation.findUnique({
		where: { tokenHash },
	});

	if (!invitation) {
		throw new AppError(404, "Invitation not found");
	}
	if (invitation.acceptedAt) {
		throw new AppError(409, "Invitation already accepted");
	}
	if (invitation.expiresAt < new Date()) {
		throw new AppError(410, "Invitation expired");
	}
	if (invitation.email.toLowerCase() !== authUser.email.toLowerCase()) {
		throw new AppError(403, "Invitation email does not match signed-in user");
	}

	const inviterProfile = await db.profile.findUnique({
		where: { userId: invitation.invitedById },
		select: { invitePath: true },
	});

	const parentPath =
		inviterProfile?.invitePath ?? buildRootInvitePath(invitation.invitedById);
	const childInvitePath = buildChildInvitePath(parentPath, authUser.id);

	await db.$transaction(async (tx) => {
		if (invitation.orgId) {
			await tx.member.upsert({
				where: {
					userId_orgId: {
						userId: authUser.id,
						orgId: invitation.orgId,
					},
				},
				create: {
					userId: authUser.id,
					orgId: invitation.orgId,
				},
				update: {},
			});
		}

		await tx.workspaceMember.upsert({
			where: {
				workspaceId_userId: {
					workspaceId: invitation.workspaceId,
					userId: authUser.id,
				},
			},
			create: {
				workspaceId: invitation.workspaceId,
				userId: authUser.id,
				role: invitation.role,
			},
			update: {
				role: invitation.role,
			},
		});

		const existingProfile = await tx.profile.findUnique({
			where: { userId: authUser.id },
		});

		if (existingProfile) {
			await tx.profile.update({
				where: { userId: authUser.id },
				data: {
					orgId: existingProfile.orgId ?? invitation.orgId,
					invitedById: existingProfile.invitedById ?? invitation.invitedById,
					invitePath:
						existingProfile.invitePath === "/"
							? childInvitePath
							: existingProfile.invitePath,
				},
			});
		} else {
			const [firstName = authUser.name, ...rest] = authUser.name.split(" ");
			await tx.profile.create({
				data: {
					userId: authUser.id,
					accountType: invitation.orgId ? "ORGANIZATION" : "INDIVIDUAL",
					firstName,
					lastName: rest.join(" ") || "-",
					jobRole: "Member",
					industry: "General",
					orgId: invitation.orgId,
					invitedById: invitation.invitedById,
					invitePath: childInvitePath,
				},
			});
		}

		await tx.invitation.update({
			where: { id: invitation.id },
			data: { acceptedAt: new Date() },
		});

		await tx.session.update({
			where: { id: authSessionId },
			data: {
				activeWorkspaceId: invitation.workspaceId,
				activeOrganizationId: invitation.orgId,
			},
		});
	});

	return {
		accepted: true,
		workspaceId: invitation.workspaceId,
		role: invitation.role,
	};
}

import { createHash, randomBytes } from "node:crypto";
import {
	acceptInvitationSchema,
	createWorkspaceSchema,
	inviteMemberSchema,
} from "@workspace/shared";
import { Router, type Router as ExpressRouter } from "express";
import {
	buildChildInvitePath,
	buildRootInvitePath,
	canInviteRole,
	getVisibleProfileFilter,
} from "../../lib/invite-path";
import { prisma } from "../../lib/prisma";
import {
	type AuthenticatedRequest,
	requireAuth,
	requireWorkspaceRole,
} from "../../middlewares/auth.middleware";

export const workspacesRouter: ExpressRouter = Router();

workspacesRouter.use(requireAuth);

function hashToken(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

workspacesRouter.get("/", async (req, res) => {
	const { authUser } = req as AuthenticatedRequest;

	const memberships = await prisma.workspaceMember.findMany({
		where: { userId: authUser.id },
		include: {
			workspace: true,
		},
		orderBy: { createdAt: "asc" },
	});

	res.json({
		workspaces: memberships.map((m) => ({
			...m.workspace,
			role: m.role,
		})),
	});
});

workspacesRouter.post("/", async (req, res) => {
	const { authUser, authSession } = req as AuthenticatedRequest;

	const parsed = createWorkspaceSchema.safeParse(req.body);
	if (!parsed.success) {
		res
			.status(400)
			.json({ error: "Invalid input", issues: parsed.error.issues });
		return;
	}

	const profile = await prisma.profile.findUnique({
		where: { userId: authUser.id },
	});

	if (!profile) {
		res.status(400).json({ error: "Complete onboarding first" });
		return;
	}

	if (profile.accountType === "INDIVIDUAL") {
		res.status(403).json({
			error: "Individual accounts are limited to their personal workspace",
		});
		return;
	}

	const superAdminMembership = await prisma.workspaceMember.findFirst({
		where: {
			userId: authUser.id,
			role: "SUPER_ADMIN",
			workspace: { orgId: profile.orgId },
		},
	});

	if (!superAdminMembership) {
		res
			.status(403)
			.json({ error: "Only organization SUPER_ADMIN can create workspaces" });
		return;
	}

	const workspace = await prisma.$transaction(async (tx) => {
		const created = await tx.workspace.create({
			data: {
				name: parsed.data.name,
				orgId: profile.orgId,
				createdById: authUser.id,
				isPersonal: false,
			},
		});

		await tx.workspaceMember.create({
			data: {
				workspaceId: created.id,
				userId: authUser.id,
				role: "SUPER_ADMIN",
			},
		});

		await tx.session.update({
			where: { id: authSession.id },
			data: { activeWorkspaceId: created.id },
		});

		return created;
	});

	res.status(201).json({ workspace });
});

workspacesRouter.get(
	"/:workspaceId/members",
	requireWorkspaceRole("SUPER_ADMIN", "ADMIN", "USER"),
	async (req, res) => {
		const { authUser, workspaceContext } = req as AuthenticatedRequest;
		const { workspaceId, role, invitePath } = workspaceContext!;

		const profileFilter = getVisibleProfileFilter(role, authUser.id, invitePath);

		const members = await prisma.workspaceMember.findMany({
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

		res.json({ members });
	},
);

workspacesRouter.post(
	"/:workspaceId/invitations",
	requireWorkspaceRole("SUPER_ADMIN", "ADMIN"),
	async (req, res) => {
		const { authUser, workspaceContext } = req as AuthenticatedRequest;
		const { workspaceId, role: inviterRole } = workspaceContext!;

		const parsed = inviteMemberSchema.safeParse(req.body);
		if (!parsed.success) {
			res
				.status(400)
				.json({ error: "Invalid input", issues: parsed.error.issues });
			return;
		}

		const { email, role: targetRole } = parsed.data;

		if (!canInviteRole(inviterRole, targetRole)) {
			res.status(403).json({
				error: `Role ${inviterRole} is not permitted to invite ${targetRole}`,
			});
			return;
		}

		const workspace = await prisma.workspace.findUnique({
			where: { id: workspaceId },
			select: { id: true, orgId: true, isPersonal: true },
		});

		if (!workspace || workspace.isPersonal) {
			res
				.status(400)
				.json({ error: "Cannot invite members to a personal workspace" });
			return;
		}

		const rawToken = randomBytes(32).toString("hex");
		const tokenHash = hashToken(rawToken);
		const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

		const invitation = await prisma.invitation.create({
			data: {
				email: email.toLowerCase(),
				role: targetRole,
				workspaceId: workspace.id,
				orgId: workspace.orgId,
				invitedById: authUser.id,
				tokenHash,
				expiresAt,
			},
		});

		res.status(201).json({
			invitation: {
				id: invitation.id,
				email: invitation.email,
				role: invitation.role,
				workspaceId: invitation.workspaceId,
				expiresAt: invitation.expiresAt,
			},
			// Returned for dev/testing until email delivery job is wired
			token: rawToken,
		});
	},
);

workspacesRouter.post("/invitations/accept", async (req, res) => {
	const { authUser, authSession } = req as AuthenticatedRequest;

	const parsed = acceptInvitationSchema.safeParse(req.body);
	if (!parsed.success) {
		res
			.status(400)
			.json({ error: "Invalid input", issues: parsed.error.issues });
		return;
	}

	const tokenHash = hashToken(parsed.data.token);
	const invitation = await prisma.invitation.findUnique({
		where: { tokenHash },
	});

	if (!invitation) {
		res.status(404).json({ error: "Invitation not found" });
		return;
	}
	if (invitation.acceptedAt) {
		res.status(409).json({ error: "Invitation already accepted" });
		return;
	}
	if (invitation.expiresAt < new Date()) {
		res.status(410).json({ error: "Invitation expired" });
		return;
	}
	if (invitation.email.toLowerCase() !== authUser.email.toLowerCase()) {
		res
			.status(403)
			.json({ error: "Invitation email does not match signed-in user" });
		return;
	}

	const inviterProfile = await prisma.profile.findUnique({
		where: { userId: invitation.invitedById },
		select: { invitePath: true },
	});

	const parentPath =
		inviterProfile?.invitePath ?? buildRootInvitePath(invitation.invitedById);
	const childInvitePath = buildChildInvitePath(parentPath, authUser.id);

	await prisma.$transaction(async (tx) => {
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
			where: { id: authSession.id },
			data: {
				activeWorkspaceId: invitation.workspaceId,
				activeOrganizationId: invitation.orgId,
			},
		});
	});

	res.json({
		accepted: true,
		workspaceId: invitation.workspaceId,
		role: invitation.role,
	});
});

import { onboardingSchema } from "@workspace/shared";
import { Router, type Router as ExpressRouter } from "express";
import { buildRootInvitePath } from "../../lib/invite-path";
import { prisma } from "../../lib/prisma";
import {
	type AuthenticatedRequest,
	requireAuth,
} from "../../middlewares/auth.middleware";

export const usersRouter: ExpressRouter = Router();

usersRouter.use(requireAuth);

usersRouter.get("/me", async (req, res) => {
	const { authUser } = req as AuthenticatedRequest;

	const user = await prisma.user.findUnique({
		where: { id: authUser.id },
		select: {
			id: true,
			name: true,
			email: true,
			emailVerified: true,
			image: true,
			profile: true,
			workspaceMemberships: {
				include: {
					workspace: true,
				},
			},
		},
	});

	if (!user) {
		res.status(404).json({ error: "User not found" });
		return;
	}

	res.json({ user });
});

usersRouter.post("/onboarding", async (req, res) => {
	const { authUser, authSession } = req as AuthenticatedRequest;

	const parsed = onboardingSchema.safeParse(req.body);
	if (!parsed.success) {
		res
			.status(400)
			.json({ error: "Invalid input", issues: parsed.error.issues });
		return;
	}

	const existingProfile = await prisma.profile.findUnique({
		where: { userId: authUser.id },
	});
	if (existingProfile) {
		res.status(409).json({ error: "Onboarding already completed" });
		return;
	}

	const data = parsed.data;
	const invitePath = buildRootInvitePath(authUser.id);

	const result = await prisma.$transaction(async (tx) => {
		if (data.accountType === "INDIVIDUAL") {
			const profile = await tx.profile.create({
				data: {
					userId: authUser.id,
					accountType: "INDIVIDUAL",
					firstName: data.firstName,
					lastName: data.lastName,
					jobRole: data.jobRole,
					industry: data.industry,
					orgId: null,
					invitePath,
				},
			});

			const workspace = await tx.workspace.create({
				data: {
					name: data.workspaceName ?? `${data.firstName}'s Workspace`,
					orgId: null,
					createdById: authUser.id,
					isPersonal: true,
				},
			});

			await tx.workspaceMember.create({
				data: {
					workspaceId: workspace.id,
					userId: authUser.id,
					role: "SUPER_ADMIN",
				},
			});

			await tx.session.update({
				where: { id: authSession.id },
				data: {
					activeWorkspaceId: workspace.id,
					activeOrganizationId: null,
				},
			});

			return { profile, organization: null, workspace };
		}

		const organization = await tx.organization.create({
			data: {
				name: data.organization!.name,
				websiteUrl: data.organization?.websiteUrl,
				ownerId: authUser.id,
			},
		});

		await tx.member.create({
			data: {
				userId: authUser.id,
				orgId: organization.id,
			},
		});

		const profile = await tx.profile.create({
			data: {
				userId: authUser.id,
				accountType: "ORGANIZATION",
				firstName: data.firstName,
				lastName: data.lastName,
				jobRole: data.jobRole,
				industry: data.industry,
				orgId: organization.id,
				invitePath,
			},
		});

		const workspace = await tx.workspace.create({
			data: {
				name: data.workspaceName ?? `${organization.name} Workspace`,
				orgId: organization.id,
				createdById: authUser.id,
				isPersonal: false,
			},
		});

		await tx.workspaceMember.create({
			data: {
				workspaceId: workspace.id,
				userId: authUser.id,
				role: "SUPER_ADMIN",
			},
		});

		await tx.session.update({
			where: { id: authSession.id },
			data: {
				activeOrganizationId: organization.id,
				activeWorkspaceId: workspace.id,
			},
		});

		return { profile, organization, workspace };
	});

	res.status(201).json(result);
});

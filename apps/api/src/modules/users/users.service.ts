import type { OnboardingInput } from "@workspace/shared";
import type { PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import type { Mailer } from "../../lib/email";
import { buildRootInvitePath } from "../../lib/policy";
import type { AuthUser } from "../../types/auth-locals";

function buildInitials(firstName: string, lastName: string): string {
	const first = firstName.trim().charAt(0).toUpperCase();
	const last = lastName.trim().charAt(0).toUpperCase();
	return `${first}${last}` || "U";
}

export interface UsersServiceDeps {
	db: PrismaClient;
	mailer: Pick<Mailer, "sendWelcomeEmail">;
}

export async function getCurrentUser(db: PrismaClient, userId: string) {
	const user = await db.user.findUnique({
		where: { id: userId },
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
		throw new AppError(404, "User not found");
	}

	return {
		...user,
		onboardingCompleted: Boolean(user.profile),
	};
}

export async function completeOnboarding(
	deps: UsersServiceDeps,
	params: {
		authUser: AuthUser;
		authSessionId: string;
		input: OnboardingInput;
	},
) {
	const { authUser, authSessionId, input } = params;

	if (!authUser.emailVerified) {
		throw new AppError(403, "Email verification required");
	}

	const existingProfile = await deps.db.profile.findUnique({
		where: { userId: authUser.id },
	});
	if (existingProfile) {
		throw new AppError(409, "Onboarding already completed");
	}

	const fullName = `${input.firstName} ${input.lastName}`;
	const workspaceName = `${buildInitials(input.firstName, input.lastName)}'s workspace`;
	const invitePath = buildRootInvitePath(authUser.id);

	const result = await deps.db.$transaction(async (tx) => {
		await tx.user.update({
			where: { id: authUser.id },
			data: { name: fullName },
		});

		let organizationId: string | null = null;
		if (input.accountType === "ORGANIZATION") {
			const organization = await tx.organization.create({
				data: {
					name: input.organizationName,
					websiteUrl: input.organizationWebsiteUrl,
					ownerId: authUser.id,
				},
			});
			organizationId = organization.id;

			await tx.member.create({
				data: {
					userId: authUser.id,
					orgId: organization.id,
				},
			});
		}

		const profile = await tx.profile.create({
			data: {
				userId: authUser.id,
				accountType: input.accountType,
				firstName: input.firstName,
				lastName: input.lastName,
				jobRole: input.jobRole,
				industry: input.industry,
				orgId: organizationId,
				invitePath,
			},
		});

		const workspace = await tx.workspace.create({
			data: {
				name: workspaceName,
				orgId: organizationId,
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
			where: { id: authSessionId },
			data: {
				activeOrganizationId: organizationId,
				activeWorkspaceId: workspace.id,
			},
		});

		return { profile, workspaceId: workspace.id, organizationId };
	});

	void deps.mailer.sendWelcomeEmail(authUser.email, fullName);

	return result;
}

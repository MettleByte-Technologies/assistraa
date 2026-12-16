import {
	invitedOnboardingSchema,
	type ListUsersQuery,
	onboardingSchema,
	type Role,
	type UpdateOrgUserInput,
} from "@workspace/shared";
import type { PrismaClient } from "../../generated/prisma/client";
import { loadActor, resolveWorkspaceRole } from "../../lib/actor";
import { AppError } from "../../lib/app-error";
import type { Mailer } from "../../lib/email";
import {
	type Actor,
	assertCan,
	can,
	invitableRoles,
	visibleProfilesWhere,
	visibleWorkspacesWhere,
} from "../../lib/policy";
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

export async function getCurrentUser(
	db: PrismaClient,
	userId: string,
	activeWorkspaceId: string | null = null,
) {
	const user = await db.user.findUnique({
		where: { id: userId },
		select: {
			id: true,
			name: true,
			email: true,
			emailVerified: true,
			image: true,
			profile: true,
			orgMemberships: {
				select: {
					orgId: true,
					role: true,
				},
			},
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

	const { orgMemberships, ...rest } = user;
	const activeOrgRole = user.profile
		? user.profile.orgId
			? (orgMemberships.find((m) => m.orgId === user.profile?.orgId)?.role ??
				null)
			: "SUPER_ADMIN"
		: null;

	const pendingInvite = user.profile
		? null
		: await db.invitation.findFirst({
				where: {
					invitedUserId: userId,
					status: "PENDING",
					expiresAt: { gt: new Date() },
					acceptedAt: null,
					revokedAt: null,
				},
				select: { id: true },
			});

	return {
		...rest,
		role: activeOrgRole,
		activeWorkspaceId,
		onboardingCompleted: Boolean(user.profile),
		hasPendingInvite: Boolean(pendingInvite),
	};
}

export async function completeOnboarding(
	deps: UsersServiceDeps,
	params: {
		authUser: AuthUser;
		authSessionId: string;
		rawInput: unknown;
	},
) {
	const { authUser, authSessionId, rawInput } = params;

	if (!authUser.emailVerified) {
		throw new AppError(403, "Email verification required");
	}

	const existingProfile = await deps.db.profile.findUnique({
		where: { userId: authUser.id },
	});
	if (existingProfile) {
		throw new AppError(409, "Onboarding already completed");
	}

	const pendingInvitation = await deps.db.invitation.findFirst({
		where: {
			invitedUserId: authUser.id,
			status: "PENDING",
			expiresAt: { gt: new Date() },
			acceptedAt: null,
			revokedAt: null,
		},
		include: {
			workspaces: {
				include: {
					workspace: {
						select: { id: true, deletedAt: true },
					},
				},
			},
		},
	});

	if (pendingInvitation) {
		const input = invitedOnboardingSchema.parse(rawInput);
		const accountType =
			pendingInvitation.type === "ORG_MEMBER" ? "ORGANIZATION" : "INDIVIDUAL";
		const organizationId =
			pendingInvitation.type === "ORG_MEMBER" ? pendingInvitation.orgId : null;
		const fullName = `${input.firstName} ${input.lastName}`;
		const workspaceName = `${buildInitials(input.firstName, input.lastName)}'s workspace`;
		const invitedWorkspaceIds = pendingInvitation.workspaces
			.filter((iw) => iw.workspace.deletedAt === null)
			.map((iw) => iw.workspace.id);

		const result = await deps.db.$transaction(async (tx) => {
			await tx.user.update({
				where: { id: authUser.id },
				data: { name: fullName },
			});

			const profile = await tx.profile.create({
				data: {
					userId: authUser.id,
					accountType,
					firstName: input.firstName,
					lastName: input.lastName,
					jobRole: input.jobRole,
					industry: input.industry,
					orgId: organizationId,
					invitedById: pendingInvitation.invitedById,
				},
			});

			if (pendingInvitation.type === "ORG_MEMBER" && organizationId) {
				await tx.member.create({
					data: {
						userId: authUser.id,
						orgId: organizationId,
						role: pendingInvitation.role,
					},
				});

				const inviterAncestors = await tx.inviteLineage.findMany({
					where: { descendantId: pendingInvitation.invitedById },
					select: { ancestorId: true },
				});
				const ancestorIds = [
					pendingInvitation.invitedById,
					...inviterAncestors.map((a) => a.ancestorId),
				];
				await tx.inviteLineage.createMany({
					data: ancestorIds.map((ancestorId) => ({
						ancestorId,
						descendantId: authUser.id,
					})),
					skipDuplicates: true,
				});
			}

			const personalWorkspace = await tx.workspace.create({
				data: {
					name: workspaceName,
					orgId: organizationId,
					createdById: authUser.id,
					isPersonal: true,
				},
			});

			await tx.workspaceMember.create({
				data: {
					workspaceId: personalWorkspace.id,
					userId: authUser.id,
					role:
						pendingInvitation.type === "WORKSPACE_GUEST" ? "SUPER_ADMIN" : null,
				},
			});

			if (invitedWorkspaceIds.length > 0) {
				await tx.workspaceMember.createMany({
					data: invitedWorkspaceIds.map((workspaceId) => ({
						workspaceId,
						userId: authUser.id,
						role:
							pendingInvitation.type === "WORKSPACE_GUEST"
								? pendingInvitation.role
								: null,
					})),
					skipDuplicates: true,
				});
			}

			await tx.invitation.update({
				where: { id: pendingInvitation.id },
				data: {
					status: "ACCEPTED",
					acceptedAt: new Date(),
				},
			});

			await tx.session.update({
				where: { id: authSessionId },
				data: {
					activeOrganizationId: organizationId,
					activeWorkspaceId: invitedWorkspaceIds[0] ?? personalWorkspace.id,
				},
			});

			return {
				profile,
				workspaceId: invitedWorkspaceIds[0] ?? personalWorkspace.id,
				organizationId,
			};
		});

		void deps.mailer.sendWelcomeEmail(authUser.email, fullName);

		return result;
	}

	const input = onboardingSchema.parse(rawInput);
	const fullName = `${input.firstName} ${input.lastName}`;
	const workspaceName = `${buildInitials(input.firstName, input.lastName)}'s workspace`;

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
					orgId: organizationId,
					role: "SUPER_ADMIN",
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
				role: input.accountType === "INDIVIDUAL" ? "SUPER_ADMIN" : null,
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

async function getAssignableWorkspaces(db: PrismaClient, actor: Actor) {
	if (actor.role === "USER") {
		return [];
	}

	if (actor.orgId === null || actor.accountType === "INDIVIDUAL") {
		return db.workspace.findMany({
			where: {
				deletedAt: null,
				orgId: null,
				createdById: actor.userId,
			},
			select: { id: true, name: true, isPersonal: true },
			orderBy: { createdAt: "asc" },
		});
	}

	if (actor.role === "SUPER_ADMIN") {
		return db.workspace.findMany({
			where: {
				deletedAt: null,
				orgId: actor.orgId,
			},
			select: { id: true, name: true, isPersonal: true },
			orderBy: { createdAt: "asc" },
		});
	}

	return db.workspace.findMany({
		where: {
			deletedAt: null,
			orgId: actor.orgId,
			members: { some: { userId: actor.userId } },
		},
		select: { id: true, name: true, isPersonal: true },
		orderBy: { createdAt: "asc" },
	});
}

function paginateUserRows<
	TUser extends {
		id: string;
		name: string;
		email: string;
		role: string;
		status: string;
	},
	TInvitation extends {
		id: string;
		email: string;
		role: string;
		status: string;
	},
>(
	users: TUser[],
	invitations: TInvitation[],
	params: {
		search?: string;
		sortBy?: ListUsersQuery["sortBy"];
		sortOrder?: ListUsersQuery["sortOrder"];
		page?: number;
		pageSize?: number;
	},
) {
	const search = params.search?.toLocaleLowerCase();
	const rows = [
		...users
			.filter(
				(user) =>
					!search ||
					`${user.name} ${user.email}`.toLocaleLowerCase().includes(search),
			)
			.map((value) => ({ kind: "user" as const, value })),
		...invitations
			.filter(
				(invitation) =>
					!search || invitation.email.toLocaleLowerCase().includes(search),
			)
			.map((value) => ({ kind: "invitation" as const, value })),
	];
	const fieldValue = (row: (typeof rows)[number]) => {
		if (params.sortBy === "role") return row.value.role;
		if (params.sortBy === "status") return row.value.status;
		return row.kind === "user" ? row.value.name : row.value.email;
	};
	rows.sort((a, b) => {
		const result = fieldValue(a).localeCompare(fieldValue(b), undefined, {
			sensitivity: "base",
		});
		return (
			(params.sortOrder === "desc" ? -result : result) ||
			a.kind.localeCompare(b.kind)
		);
	});
	const pageIndex = params.page ?? 1;
	const pageSize = params.pageSize ?? 10;
	const start = (pageIndex - 1) * pageSize;
	const page = rows.slice(start, start + pageSize);
	return {
		users: page
			.filter((row) => row.kind === "user")
			.map((row) => row.value as TUser),
		invitations: page
			.filter((row) => row.kind === "invitation")
			.map((row) => row.value as TInvitation),
		rowOrder: page.map((row) => ({ kind: row.kind, id: row.value.id })),
		totalRows: rows.length,
	};
}

export async function listWorkspaceUsers(
	db: PrismaClient,
	params: {
		userId: string;
		activeWorkspaceId: string | null;
		workspaceId?: string;
		search?: string;
		sortBy?: ListUsersQuery["sortBy"];
		sortOrder?: ListUsersQuery["sortOrder"];
		page?: number;
		pageSize?: number;
	},
) {
	const actor = await loadActor(db, params.userId);
	assertCan(actor, "member:list");

	let targetWorkspaceId = params.workspaceId ?? params.activeWorkspaceId;
	const assignableWorkspaces = await getAssignableWorkspaces(db, actor);
	const allowedRoles = invitableRoles(actor);

	if (!targetWorkspaceId) {
		const fallbackWorkspace = await db.workspace.findFirst({
			where: visibleWorkspacesWhere(actor),
			orderBy: [{ isPersonal: "desc" }, { createdAt: "asc" }],
			select: { id: true },
		});
		targetWorkspaceId = fallbackWorkspace?.id ?? null;
	}

	if (!targetWorkspaceId) {
		return {
			users: [],
			invitations: [],
			rowOrder: [],
			page: params.page,
			pageSize: params.pageSize,
			totalRows: 0,
			canInvite: can(actor, "member:invite"),
			invitableRoles: allowedRoles,
			editableWorkspaces: assignableWorkspaces,
		};
	}

	const workspace = await db.workspace.findFirst({
		where: {
			AND: [{ id: targetWorkspaceId }, visibleWorkspacesWhere(actor)],
		},
		select: {
			id: true,
			name: true,
			isPersonal: true,
			orgId: true,
			createdById: true,
		},
	});

	if (!workspace) {
		throw new AppError(404, "Workspace not found");
	}

	const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);
	assertCan(actor, "member:list", { resolvedRole });

	if (workspace.orgId === null) {
		if (workspace.createdById !== actor.userId) {
			throw new AppError(403, "Forbidden");
		}
		const [wsMembers, invitations] = await Promise.all([
			db.workspaceMember.findMany({
				where: { workspaceId: workspace.id },
				include: {
					user: {
						select: { id: true, name: true, email: true, image: true },
					},
				},
				orderBy: { createdAt: "asc" },
			}),
			db.invitation.findMany({
				where: {
					invitedById: actor.userId,
					status: { in: ["PENDING", "EXPIRED", "REVOKED"] },
					workspaces: { some: { workspaceId: workspace.id } },
				},
				include: {
					workspaces: {
						include: {
							workspace: {
								select: { id: true, name: true, isPersonal: true },
							},
						},
					},
				},
				orderBy: { createdAt: "desc" },
			}),
		]);

		const mappedUsers = wsMembers.map((wm) => {
			const isSelf = wm.userId === actor.userId;
			const memberRole = wm.role ?? "USER";
			return {
				id: wm.user.id,
				name: wm.user.name,
				email: wm.user.email,
				image: wm.user.image,
				role: memberRole,
				status: "ACCEPTED" as const,
				workspaces: [
					{
						id: workspace.id,
						name: workspace.name,
						isPersonal: workspace.isPersonal,
					},
				],
				createdAt: wm.createdAt,
				permissions: {
					canEdit: !isSelf,
					canEditRole: !isSelf,
					canEditWorkspaces: false,
					canDelete: !isSelf,
				},
			};
		});

		const mappedInvitations = invitations.map((inv) => {
			const canManage = can(actor, "invitation:manage", {
				invitedById: inv.invitedById,
			});
			return {
				id: inv.id,
				email: inv.email,
				role: inv.role,
				status: inv.status,
				workspaces: inv.workspaces.map((iw) => iw.workspace),
				createdAt: inv.createdAt,
				expiresAt: inv.expiresAt,
				permissions: {
					canResend: inv.status === "PENDING" && canManage,
					canRevoke: inv.status === "PENDING" && canManage,
				},
			};
		});

		const pageResult = paginateUserRows(mappedUsers, mappedInvitations, params);
		return {
			users: pageResult.users,
			invitations: pageResult.invitations,
			page: params.page,
			pageSize: params.pageSize,
			totalRows: pageResult.totalRows,
			canInvite: can(actor, "member:invite", {
				workspaceOrgId: workspace.orgId,
				workspaceOwnerId: workspace.createdById,
				resolvedRole,
			}),
			invitableRoles: allowedRoles,
			editableWorkspaces: assignableWorkspaces,
		};
	}

	const orgId = actor.orgId;
	if (!orgId) {
		throw new AppError(403, "Forbidden");
	}

	const [orgSuperAdminCount, members, invitations] = await Promise.all([
		db.member.count({
			where: { orgId, role: "SUPER_ADMIN" },
		}),
		db.member.findMany({
			where: {
				orgId,
				user: {
					profile: visibleProfilesWhere(actor),
					workspaceMemberships: {
						some: { workspaceId: workspace.id },
					},
				},
			},
			include: {
				user: {
					select: {
						id: true,
						name: true,
						email: true,
						image: true,
						workspaceMemberships: {
							where: {
								workspace: visibleWorkspacesWhere(actor),
							},
							include: {
								workspace: {
									select: { id: true, name: true, isPersonal: true },
								},
							},
							orderBy: { createdAt: "asc" },
						},
					},
				},
			},
			orderBy: { createdAt: "asc" },
		}),
		db.invitation.findMany({
			where: {
				orgId,
				status: { in: ["PENDING", "EXPIRED", "REVOKED"] },
				workspaces: { some: { workspaceId: workspace.id } },
				...(actor.role === "ADMIN" ? { invitedById: actor.userId } : {}),
			},
			include: {
				workspaces: {
					include: {
						workspace: {
							select: { id: true, name: true, isPersonal: true },
						},
					},
				},
			},
			orderBy: { createdAt: "desc" },
		}),
	]);

	const mappedUsers = members.map((member) => {
		const isSelf = member.userId === actor.userId;
		const canEditRole = can(actor, "member:change-role", {
			memberId: member.userId,
			memberRole: member.role,
			orgSuperAdminCount,
		});
		const canEditWorkspaces =
			assignableWorkspaces.length > 0 &&
			!(actor.accountType === "INDIVIDUAL" && isSelf) &&
			can(actor, "member:manage-workspaces", {
				memberId: member.userId,
				memberRole: member.role,
			});
		const canDelete = can(actor, "member:remove", {
			memberId: member.userId,
			memberRole: member.role,
			orgSuperAdminCount,
		});

		return {
			id: member.user.id,
			name: member.user.name,
			email: member.user.email,
			image: member.user.image,
			role: member.role,
			status: "ACCEPTED" as const,
			workspaces: member.user.workspaceMemberships.map((wm) => wm.workspace),
			createdAt: member.createdAt,
			permissions: {
				canEdit: canEditRole || canEditWorkspaces,
				canEditRole,
				canEditWorkspaces,
				canDelete,
			},
		};
	});

	const mappedInvitations = invitations.map((inv) => {
		const canManage = can(actor, "invitation:manage", {
			invitedById: inv.invitedById,
		});
		return {
			id: inv.id,
			email: inv.email,
			role: inv.role,
			status: inv.status,
			workspaces: inv.workspaces.map((iw) => iw.workspace),
			createdAt: inv.createdAt,
			expiresAt: inv.expiresAt,
			permissions: {
				canResend: inv.status === "PENDING" && canManage,
				canRevoke: inv.status === "PENDING" && canManage,
			},
		};
	});

	const pageResult = paginateUserRows(mappedUsers, mappedInvitations, params);
	return {
		users: pageResult.users,
		invitations: pageResult.invitations,
		page: params.page,
		pageSize: params.pageSize,
		totalRows: pageResult.totalRows,
		canInvite: can(actor, "member:invite"),
		invitableRoles: allowedRoles,
		editableWorkspaces: assignableWorkspaces,
	};
}

export async function updateOrgUser(
	db: PrismaClient,
	params: {
		actorUserId: string;
		targetUserId: string;
		input: UpdateOrgUserInput;
	},
) {
	const actor = await loadActor(db, params.actorUserId);
	if (!actor.orgId) {
		throw new AppError(403, "Forbidden");
	}
	const orgId = actor.orgId;

	const targetMember = await db.member.findFirst({
		where: {
			userId: params.targetUserId,
			orgId,
			user: {
				profile: visibleProfilesWhere(actor),
			},
		},
		select: {
			userId: true,
			role: true,
		},
	});

	if (!targetMember) {
		throw new AppError(404, "User not found");
	}

	if (params.input.role !== undefined) {
		const orgSuperAdminCount = await db.member.count({
			where: { orgId, role: "SUPER_ADMIN" },
		});
		assertCan(actor, "member:change-role", {
			memberId: params.targetUserId,
			memberRole: targetMember.role,
			newRole: params.input.role as Role,
			orgSuperAdminCount,
		});
	}

	let assignableWorkspaceIds: string[] = [];
	let nextWorkspaceIds: string[] = [];

	if (params.input.workspaceIds !== undefined) {
		assertCan(actor, "member:manage-workspaces", {
			memberId: params.targetUserId,
			memberRole: targetMember.role,
		});

		const assignableWorkspaces = await getAssignableWorkspaces(db, actor);
		assignableWorkspaceIds = assignableWorkspaces.map((w) => w.id);
		const assignableSet = new Set(assignableWorkspaceIds);

		nextWorkspaceIds = [...new Set(params.input.workspaceIds)];
		if (nextWorkspaceIds.some((id) => !assignableSet.has(id))) {
			throw new AppError(403, "One or more workspaces are not assignable");
		}
	}

	await db.$transaction(async (tx) => {
		if (params.input.role !== undefined) {
			await tx.member.update({
				where: {
					userId_orgId: {
						userId: params.targetUserId,
						orgId,
					},
				},
				data: { role: params.input.role as Role },
			});
		}

		if (params.input.workspaceIds !== undefined) {
			const toRemove = assignableWorkspaceIds.filter(
				(id) => !nextWorkspaceIds.includes(id),
			);

			if (toRemove.length > 0) {
				await tx.workspaceMember.deleteMany({
					where: {
						userId: params.targetUserId,
						workspaceId: { in: toRemove },
					},
				});
			}

			if (nextWorkspaceIds.length > 0) {
				await tx.workspaceMember.createMany({
					data: nextWorkspaceIds.map((workspaceId) => ({
						workspaceId,
						userId: params.targetUserId,
					})),
					skipDuplicates: true,
				});
			}
		}
	});

	return { updated: true, userId: params.targetUserId };
}

export async function removeOrgUser(
	db: PrismaClient,
	params: {
		actorUserId: string;
		targetUserId: string;
	},
) {
	const actor = await loadActor(db, params.actorUserId);
	if (!actor.orgId) {
		throw new AppError(403, "Forbidden");
	}
	const orgId = actor.orgId;

	const targetMember = await db.member.findFirst({
		where: {
			userId: params.targetUserId,
			orgId,
			user: {
				profile: visibleProfilesWhere(actor),
			},
		},
		select: {
			userId: true,
			role: true,
		},
	});

	if (!targetMember) {
		throw new AppError(404, "User not found");
	}

	const orgSuperAdminCount = await db.member.count({
		where: { orgId, role: "SUPER_ADMIN" },
	});

	assertCan(actor, "member:remove", {
		memberId: params.targetUserId,
		memberRole: targetMember.role,
		orgSuperAdminCount,
	});

	await db.$transaction(async (tx) => {
		await tx.workspaceMember.deleteMany({
			where: {
				userId: params.targetUserId,
				workspace: { orgId },
			},
		});

		await tx.member.delete({
			where: {
				userId_orgId: {
					userId: params.targetUserId,
					orgId,
				},
			},
		});

		await tx.session.updateMany({
			where: {
				userId: params.targetUserId,
				activeOrganizationId: orgId,
			},
			data: {
				activeOrganizationId: null,
				activeWorkspaceId: null,
			},
		});
	});

	return { removed: true, userId: params.targetUserId };
}

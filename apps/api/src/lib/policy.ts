import type { AccountType, Role } from "@workspace/shared";
import { AppError } from "./app-error";

export type Action =
	| "workspace:create"
	| "workspace:edit"
	| "workspace:delete"
	| "workspace:view-members"
	| "member:list"
	| "member:invite"
	| "invitation:manage"
	| "member:remove"
	| "member:change-role"
	| "member:manage-workspaces"
	| "catalog:read"
	| "catalog:write"
	| "report:read"
	| "report:write"
	| "purchase-order:read"
	| "purchase-order:write";

export interface Actor {
	userId: string;
	role: Role;
	accountType: AccountType;
	orgId: string | null;
}

export interface Target {
	workspaceOwnerId?: string;
	workspaceIsPersonal?: boolean;
	workspaceOrgId?: string | null;
	resolvedRole?: Role | null;
	memberId?: string;
	memberRole?: Role;
	newRole?: Role;
	orgSuperAdminCount?: number;
	invitedById?: string;
}

const ALLOWED: Record<Action, readonly Role[]> = {
	"workspace:create": ["SUPER_ADMIN", "ADMIN"],
	"workspace:edit": ["SUPER_ADMIN", "ADMIN", "USER"],
	"workspace:delete": ["SUPER_ADMIN", "ADMIN"],
	"workspace:view-members": ["SUPER_ADMIN", "ADMIN", "USER"],
	"member:list": ["SUPER_ADMIN", "ADMIN"],
	"member:invite": ["SUPER_ADMIN", "ADMIN"],
	"invitation:manage": ["SUPER_ADMIN", "ADMIN"],
	"member:remove": ["SUPER_ADMIN", "ADMIN"],
	"member:change-role": ["SUPER_ADMIN"],
	"member:manage-workspaces": ["SUPER_ADMIN", "ADMIN"],
	"catalog:read": ["SUPER_ADMIN", "ADMIN", "USER"],
	"catalog:write": ["SUPER_ADMIN", "ADMIN", "USER"],
	"report:read": ["SUPER_ADMIN", "ADMIN", "USER"],
	"report:write": ["SUPER_ADMIN", "ADMIN", "USER"],
	"purchase-order:read": ["SUPER_ADMIN", "ADMIN", "USER"],
	"purchase-order:write": ["SUPER_ADMIN", "ADMIN", "USER"],
};

type ExtraRule = (
	actor: Actor,
	target?: Target,
	effectiveRole?: Role,
) => boolean;

const EXTRA_RULES: Partial<Record<Action, ExtraRule>> = {
	"workspace:create": (actor) =>
		actor.accountType === "ORGANIZATION" && actor.orgId !== null,
	"workspace:edit": (actor, target, effectiveRole) => {
		if (target?.workspaceOrgId === null) {
			return target.workspaceOwnerId === actor.userId;
		}
		if (actor.accountType === "INDIVIDUAL" || effectiveRole === "USER") {
			return target?.workspaceOwnerId === actor.userId;
		}
		return true;
	},
	"workspace:delete": (actor, target) =>
		actor.accountType === "ORGANIZATION" &&
		actor.orgId !== null &&
		!target?.workspaceIsPersonal,
	"member:invite": (actor, target) => {
		if (
			target?.workspaceOrgId === null &&
			target.workspaceOwnerId !== actor.userId
		) {
			return false;
		}
		const requestedRole = target?.newRole ?? target?.memberRole;
		return requestedRole ? invitableRoles(actor).includes(requestedRole) : true;
	},
	"invitation:manage": (actor, target) => {
		if (actor.accountType === "INDIVIDUAL" || actor.role === "ADMIN") {
			return target?.invitedById === actor.userId;
		}
		return true;
	},
	"member:remove": (actor, target, effectiveRole) => {
		if (target?.memberId === actor.userId) {
			return false;
		}
		if (
			target?.workspaceOrgId === null &&
			target.workspaceOwnerId !== actor.userId
		) {
			return false;
		}
		if (effectiveRole === "ADMIN" && target?.memberRole === "SUPER_ADMIN") {
			return false;
		}
		if (
			target?.memberRole === "SUPER_ADMIN" &&
			(target?.orgSuperAdminCount ?? 0) <= 1
		) {
			return false;
		}
		return true;
	},
	"member:change-role": (actor, target) => {
		if (target?.memberId === actor.userId) {
			return false;
		}
		if (
			actor.accountType === "INDIVIDUAL" &&
			target?.newRole === "SUPER_ADMIN"
		) {
			return false;
		}
		if (
			target?.memberRole === "SUPER_ADMIN" &&
			target?.newRole !== "SUPER_ADMIN" &&
			(target?.orgSuperAdminCount ?? 0) <= 1
		) {
			return false;
		}
		return true;
	},
	"member:manage-workspaces": (_actor, target, effectiveRole) => {
		if (effectiveRole === "ADMIN" && target?.memberRole === "SUPER_ADMIN") {
			return false;
		}
		return true;
	},
};

export function invitableRoles(actor: Actor): Role[] {
	if (actor.accountType === "INDIVIDUAL" || actor.role === "ADMIN") {
		return ["ADMIN", "USER"];
	}
	if (actor.role === "SUPER_ADMIN") {
		return ["SUPER_ADMIN", "ADMIN", "USER"];
	}
	return [];
}

export function can(actor: Actor, action: Action, target?: Target): boolean {
	const effectiveRole =
		target?.resolvedRole !== undefined ? target.resolvedRole : actor.role;
	if (!effectiveRole || !ALLOWED[action].includes(effectiveRole)) {
		return false;
	}
	const rule = EXTRA_RULES[action];
	return rule ? rule(actor, target, effectiveRole) : true;
}

export function assertCan(actor: Actor, action: Action, target?: Target): void {
	if (!can(actor, action, target)) {
		throw new AppError(403, "Forbidden");
	}
}

export interface WorkspaceAccessFacts {
	accountType: AccountType | null;
	profileOrgId: string | null;
	memberRole: Role | null;
	workspaceId: string | null;
	workspaceOrgId: string | null;
	workspaceCreatedById: string | null;
	workspaceIsPersonal: boolean | null;
	workspaceDeletedAt: Date | null;
	hasWorkspaceMembership: boolean;
	workspaceMemberRole: Role | null;
	hasLineageAccess: boolean;
}

export function resolveActorFromFacts(
	userId: string,
	facts: Pick<
		WorkspaceAccessFacts,
		"accountType" | "profileOrgId" | "memberRole"
	>,
): Actor {
	if (!facts.accountType) {
		throw new AppError(400, "Complete onboarding first");
	}
	if (!facts.profileOrgId) {
		return {
			userId,
			role: "SUPER_ADMIN",
			accountType: facts.accountType,
			orgId: null,
		};
	}
	if (!facts.memberRole) {
		throw new AppError(403, "Not a member of this organization");
	}
	return {
		userId,
		role: facts.memberRole,
		accountType: facts.accountType,
		orgId: facts.profileOrgId,
	};
}

export function isWorkspaceVisibleToActor(
	actor: Actor,
	facts: Pick<
		WorkspaceAccessFacts,
		| "workspaceId"
		| "workspaceOrgId"
		| "workspaceIsPersonal"
		| "workspaceDeletedAt"
		| "hasWorkspaceMembership"
		| "hasLineageAccess"
	>,
): boolean {
	if (!facts.workspaceId || facts.workspaceDeletedAt !== null) {
		return false;
	}
	if (actor.orgId === null || actor.accountType === "INDIVIDUAL") {
		return facts.hasWorkspaceMembership;
	}
	if (actor.role === "USER") {
		return facts.workspaceOrgId === actor.orgId && facts.hasWorkspaceMembership;
	}
	if (actor.role === "SUPER_ADMIN") {
		return facts.workspaceOrgId === actor.orgId;
	}
	return (
		facts.workspaceOrgId === actor.orgId &&
		(facts.hasWorkspaceMembership ||
			(Boolean(facts.workspaceIsPersonal) && facts.hasLineageAccess))
	);
}

export function resolveWorkspaceRoleFromFacts(
	actor: Actor,
	facts: Pick<
		WorkspaceAccessFacts,
		"workspaceOrgId" | "workspaceCreatedById" | "workspaceMemberRole"
	>,
): Role | null {
	if (facts.workspaceOrgId !== null) {
		return actor.orgId === facts.workspaceOrgId ? actor.role : null;
	}
	if (facts.workspaceCreatedById === actor.userId) {
		return "SUPER_ADMIN";
	}
	return facts.workspaceMemberRole;
}

export function evaluateWorkspaceAccess(
	userId: string,
	action: Action,
	facts: WorkspaceAccessFacts,
): { workspaceId: string; actor: Actor; resolvedRole: Role | null } {
	const actor = resolveActorFromFacts(userId, facts);
	if (!isWorkspaceVisibleToActor(actor, facts) || !facts.workspaceId) {
		throw new AppError(404, "Workspace not found");
	}
	const resolvedRole = resolveWorkspaceRoleFromFacts(actor, facts);
	assertCan(actor, action, { resolvedRole });
	return { workspaceId: facts.workspaceId, actor, resolvedRole };
}

export function visibleWorkspacesWhere(actor: Actor) {
	if (actor.orgId === null || actor.accountType === "INDIVIDUAL") {
		return {
			deletedAt: null,
			members: { some: { userId: actor.userId } },
		};
	}

	if (actor.role === "USER") {
		return {
			deletedAt: null,
			orgId: actor.orgId,
			members: { some: { userId: actor.userId } },
		};
	}

	if (actor.role === "SUPER_ADMIN") {
		return {
			deletedAt: null,
			orgId: actor.orgId,
		};
	}

	return {
		deletedAt: null,
		orgId: actor.orgId,
		OR: [
			{ members: { some: { userId: actor.userId } } },
			{
				isPersonal: true,
				createdBy: {
					lineageAncestors: {
						some: { ancestorId: actor.userId },
					},
				},
			},
		],
	};
}

export function visibleProfilesWhere(actor: Actor) {
	if (actor.accountType === "ORGANIZATION" && actor.orgId !== null) {
		if (actor.role === "SUPER_ADMIN") {
			return { orgId: actor.orgId };
		}
		if (actor.role === "ADMIN") {
			return {
				orgId: actor.orgId,
				OR: [
					{ userId: actor.userId },
					{
						user: {
							lineageAncestors: {
								some: { ancestorId: actor.userId },
							},
						},
					},
				],
			};
		}
	}
	return {
		userId: actor.userId,
	};
}

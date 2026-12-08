import type { Role } from "../generated/prisma/enums";

export type PolicyAction =
	| "workspace:create"
	| "workspace:invite"
	| "workspace:view-members";

export function buildRootInvitePath(userId: string): string {
	return `/${userId}/`;
}

export function buildChildInvitePath(
	parentPath: string,
	childUserId: string,
): string {
	const normalized = parentPath.endsWith("/") ? parentPath : `${parentPath}/`;
	return `${normalized}${childUserId}/`;
}

export function canInviteRole(inviterRole: Role, targetRole: Role): boolean {
	if (inviterRole === "SUPER_ADMIN") {
		return targetRole === "ADMIN" || targetRole === "USER";
	}
	if (inviterRole === "ADMIN") {
		return targetRole === "USER";
	}
	return false;
}

export function getVisibleProfileFilter(
	actorRole: Role,
	actorUserId: string,
	actorInvitePath: string,
): { invitePath?: { startsWith: string }; userId?: string } {
	if (actorRole === "SUPER_ADMIN") {
		return {};
	}
	if (actorRole === "ADMIN") {
		return {
			invitePath: {
				startsWith: actorInvitePath,
			},
		};
	}
	return {
		userId: actorUserId,
	};
}

export function can(
	actorRole: Role,
	action: PolicyAction,
	targetRole?: Role,
): boolean {
	switch (action) {
		case "workspace:create":
			return actorRole === "SUPER_ADMIN";
		case "workspace:invite":
			return targetRole
				? canInviteRole(actorRole, targetRole)
				: actorRole !== "USER";
		case "workspace:view-members":
			return true;
	}
}

import type { Role } from "../generated/prisma/enums";

/**
 * Builds the root invitePath for an uninvited user (e.g. org founder or individual).
 */
export function buildRootInvitePath(userId: string): string {
	return `/${userId}/`;
}

/**
 * Appends a newly invited user's ID to the inviter's invitePath.
 */
export function buildChildInvitePath(
	parentPath: string,
	childUserId: string,
): string {
	const normalized = parentPath.endsWith("/") ? parentPath : `${parentPath}/`;
	return `${normalized}${childUserId}/`;
}

/**
 * Returns a Prisma `ProfileWhereInput` filter enforcing invite-tree visibility:
 * - `SUPER_ADMIN`: sees all profiles in the workspace/org.
 * - `ADMIN`: sees only profiles within their own `invitePath` subtree.
 * - `USER`: sees only their own profile.
 */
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

/**
 * Checks whether `inviterRole` is allowed to invite a user with `targetRole`.
 * - `SUPER_ADMIN` can invite `ADMIN` or `USER`.
 * - `ADMIN` can invite `USER` only.
 */
export function canInviteRole(inviterRole: Role, targetRole: Role): boolean {
	if (inviterRole === "SUPER_ADMIN") {
		return targetRole === "ADMIN" || targetRole === "USER";
	}
	if (inviterRole === "ADMIN") {
		return targetRole === "USER";
	}
	return false;
}

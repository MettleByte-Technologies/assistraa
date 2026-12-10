import type { InvitationStatus, Role } from "@workspace/shared";

export const ROLE_LABELS: Record<Role, string> = {
	SUPER_ADMIN: "Super Admin",
	ADMIN: "Admin",
	USER: "User",
};

export const INVITATION_STATUS_LABELS: Record<InvitationStatus, string> = {
	PENDING: "Pending",
	ACCEPTED: "Accepted",
	EXPIRED: "Expired",
	REVOKED: "Revoked",
};

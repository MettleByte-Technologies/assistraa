import { z } from "zod";

export const ROLES = ["SUPER_ADMIN", "ADMIN", "USER"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const INVITATION_TYPES = ["ORG_MEMBER", "WORKSPACE_GUEST"] as const;
export const invitationTypeSchema = z.enum(INVITATION_TYPES);
export type InvitationType = z.infer<typeof invitationTypeSchema>;

export const INVITATION_STATUSES = [
	"PENDING",
	"ACCEPTED",
	"EXPIRED",
	"REVOKED",
] as const;
export const invitationStatusSchema = z.enum(INVITATION_STATUSES);
export type InvitationStatus = z.infer<typeof invitationStatusSchema>;

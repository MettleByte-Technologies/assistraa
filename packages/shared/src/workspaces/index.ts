import { z } from "zod";
import { roleSchema } from "../users/onboarding";

export const createWorkspaceSchema = z.object({
	name: z.string().trim().min(1).max(150),
});

export const inviteMemberSchema = z.object({
	email: z.email(),
	role: roleSchema.refine((r) => r !== "SUPER_ADMIN", {
		message: "Cannot invite SUPER_ADMIN directly",
	}),
});

export const acceptInvitationSchema = z.object({
	token: z.string().min(1),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

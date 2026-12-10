import { z } from "zod";
import { roleSchema } from "./workspaces.enums";

export const workspaceIdParamSchema = z.object({
	workspaceId: z.uuid(),
});

export const invitationIdParamSchema = z.object({
	invitationId: z.uuid(),
});

export const createWorkspaceSchema = z.object({
	name: z.string().trim().min(1).max(150),
});

export const updateWorkspaceSchema = z.object({
	name: z.string().trim().min(1).max(150),
});

export const inviteMemberSchema = z.object({
	email: z.email(),
	role: roleSchema,
});

export const createInvitationsSchema = z.object({
	email: z.email(),
	role: roleSchema,
	workspaceIds: z
		.array(z.uuid())
		.min(1, "Please select at least one workspace."),
});

export const acceptInvitationSchema = z.object({
	token: z.string().min(1),
});

export const lookupInvitationSchema = z.object({
	token: z.string().min(1),
});

export type WorkspaceIdParam = z.infer<typeof workspaceIdParamSchema>;
export type InvitationIdParam = z.infer<typeof invitationIdParamSchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
export type CreateInvitationsInput = z.infer<typeof createInvitationsSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
export type LookupInvitationInput = z.infer<typeof lookupInvitationSchema>;

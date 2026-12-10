import type {
	CreateInvitationsInput,
	CreateWorkspaceInput,
	Role,
	UpdateWorkspaceInput,
} from "@workspace/shared";
import { http } from "@/lib/axios";

export interface WorkspacePermissions {
	canEdit: boolean;
	canDelete: boolean;
}

export interface WorkspaceSummary {
	id: string;
	name: string;
	orgId: string;
	createdById: string;
	isPersonal: boolean;
	role: Role;
	memberCount: number;
	createdAt: string;
	permissions: WorkspacePermissions;
}

export interface WorkspacesListResponse {
	workspaces: WorkspaceSummary[];
	canCreateWorkspace: boolean;
	invitableRoles: Role[];
}

export async function fetchWorkspaces(): Promise<WorkspacesListResponse> {
	return http.get<WorkspacesListResponse>("/api/workspaces");
}

export async function createWorkspace(
	input: CreateWorkspaceInput,
): Promise<{ workspace: WorkspaceSummary }> {
	return http.post<{ workspace: WorkspaceSummary }, CreateWorkspaceInput>(
		"/api/workspaces",
		input,
	);
}

export async function updateWorkspace(params: {
	workspaceId: string;
	input: UpdateWorkspaceInput;
}): Promise<{ workspace: WorkspaceSummary }> {
	return http.patch<{ workspace: WorkspaceSummary }, UpdateWorkspaceInput>(
		`/api/workspaces/${params.workspaceId}`,
		params.input,
	);
}

export async function deleteWorkspace(
	workspaceId: string,
): Promise<{ deleted: boolean; id: string }> {
	return http.delete<{ deleted: boolean; id: string }>(
		`/api/workspaces/${workspaceId}`,
	);
}

export async function switchWorkspace(
	workspaceId: string,
): Promise<{ activeWorkspaceId: string }> {
	return http.post<{ activeWorkspaceId: string }, Record<string, never>>(
		`/api/workspaces/${workspaceId}/switch`,
		{},
	);
}

export async function createBatchInvitations(
	input: CreateInvitationsInput,
): Promise<{ invitations: Array<{ id: string }> }> {
	return http.post<
		{ invitations: Array<{ id: string }> },
		CreateInvitationsInput
	>("/api/invitations", input);
}

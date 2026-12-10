import type {
	InvitationStatus,
	InvitedOnboardingInput,
	OnboardingInput,
	Role,
	UpdateOrgUserInput,
} from "@workspace/shared";
import type { CurrentUser } from "@/features/auth/api";
import { http } from "@/lib/axios";

export interface OnboardingResponse {
	profile: NonNullable<CurrentUser["profile"]>;
	workspaceId: string;
	organizationId: string | null;
}

export interface UserWorkspaceRef {
	id: string;
	name: string;
	isPersonal: boolean;
}

export interface OrgUserPermissions {
	canEdit: boolean;
	canEditRole: boolean;
	canEditWorkspaces: boolean;
	canDelete: boolean;
}

export interface OrgUserItem {
	id: string;
	name: string;
	email: string;
	image: string | null;
	role: Role;
	status: "ACCEPTED";
	workspaces: UserWorkspaceRef[];
	createdAt: string;
	permissions: OrgUserPermissions;
}

export interface WorkspaceInvitationPermissions {
	canResend: boolean;
	canRevoke: boolean;
}

export interface WorkspaceInvitationItem {
	id: string;
	email: string;
	role: Role;
	status: Extract<InvitationStatus, "PENDING" | "EXPIRED" | "REVOKED">;
	workspaces: UserWorkspaceRef[];
	createdAt: string;
	expiresAt: string;
	permissions: WorkspaceInvitationPermissions;
}

export interface WorkspaceUsersResponse {
	users: OrgUserItem[];
	invitations: WorkspaceInvitationItem[];
	canInvite: boolean;
	invitableRoles: Role[];
	editableWorkspaces: UserWorkspaceRef[];
}

export async function submitOnboarding(
	input: OnboardingInput | InvitedOnboardingInput,
): Promise<OnboardingResponse> {
	return http.post<
		OnboardingResponse,
		OnboardingInput | InvitedOnboardingInput
	>("/api/users/onboarding", input);
}

export async function fetchWorkspaceUsers(
	workspaceId?: string | null,
): Promise<WorkspaceUsersResponse> {
	const query = workspaceId
		? `?workspaceId=${encodeURIComponent(workspaceId)}`
		: "";
	return http.get<WorkspaceUsersResponse>(`/api/users${query}`);
}

export async function updateOrgUser(params: {
	userId: string;
	input: UpdateOrgUserInput;
}): Promise<{ updated: boolean; userId: string }> {
	return http.patch<{ updated: boolean; userId: string }, UpdateOrgUserInput>(
		`/api/users/${params.userId}`,
		params.input,
	);
}

export async function deleteOrgUser(
	userId: string,
): Promise<{ removed: boolean; userId: string }> {
	return http.delete<{ removed: boolean; userId: string }>(
		`/api/users/${userId}`,
	);
}

export async function resendWorkspaceInvitation(
	invitationId: string,
): Promise<{ resent: boolean }> {
	return http.post<{ resent: boolean }, Record<string, never>>(
		`/api/invitations/${invitationId}/resend`,
		{},
	);
}

export async function revokeWorkspaceInvitation(
	invitationId: string,
): Promise<{ revoked: boolean; id: string }> {
	return http.delete<{ revoked: boolean; id: string }>(
		`/api/invitations/${invitationId}`,
	);
}

import type { Role } from "../generated/prisma/enums";

export interface AuthUser {
	id: string;
	email: string;
	name: string;
	emailVerified: boolean;
}

export interface AuthSession {
	id: string;
	activeOrganizationId: string | null;
	activeWorkspaceId: string | null;
}

export interface WorkspaceContext {
	workspaceId: string;
	role: Role;
	invitePath: string;
}

export interface AuthLocals {
	authUser: AuthUser;
	authSession: AuthSession;
	workspaceContext?: WorkspaceContext;
}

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

export interface AuthLocals {
	authUser: AuthUser;
	authSession: AuthSession;
}

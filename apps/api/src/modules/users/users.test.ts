import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	resendInvitationById,
	revokeInvitationById,
} from "../invitations/invitations.service";
import {
	listWorkspaceUsers,
	removeOrgUser,
	updateOrgUser,
} from "./users.service";

interface InMemoryState {
	users: Array<{
		id: string;
		name: string;
		email: string;
		image: string | null;
	}>;
	profiles: Array<{
		userId: string;
		accountType: "INDIVIDUAL" | "ORGANIZATION";
		orgId: string | null;
	}>;
	inviteLineages: Array<{
		ancestorId: string;
		descendantId: string;
	}>;
	members: Array<{
		userId: string;
		orgId: string;
		role: "SUPER_ADMIN" | "ADMIN" | "USER";
		createdAt: Date;
	}>;
	workspaces: Array<{
		id: string;
		name: string;
		orgId: string;
		createdById: string;
		isPersonal: boolean;
		deletedAt: Date | null;
		createdAt: Date;
	}>;
	workspaceMembers: Array<{
		workspaceId: string;
		userId: string;
		createdAt: Date;
	}>;
	invitations: Array<{
		id: string;
		email: string;
		type: "ORG_MEMBER" | "WORKSPACE_GUEST";
		status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
		role: "SUPER_ADMIN" | "ADMIN" | "USER";
		orgId: string | null;
		invitedById: string;
		tokenHash: string;
		expiresAt: Date;
		acceptedAt: Date | null;
		revokedAt: Date | null;
		createdAt: Date;
	}>;
	invitationWorkspaces: Array<{
		invitationId: string;
		workspaceId: string;
	}>;
	sessions: Array<{
		id: string;
		userId: string;
		activeOrganizationId: string | null;
		activeWorkspaceId: string | null;
	}>;
}

function makeInMemoryDb(initial: Partial<InMemoryState> = {}) {
	const state: InMemoryState = {
		users: initial.users ?? [],
		profiles: initial.profiles ?? [],
		inviteLineages: initial.inviteLineages ?? [],
		members: initial.members ?? [],
		workspaces: initial.workspaces ?? [],
		workspaceMembers: initial.workspaceMembers ?? [],
		invitations: initial.invitations ?? [],
		invitationWorkspaces: initial.invitationWorkspaces ?? [],
		sessions: initial.sessions ?? [],
	};

	const matchesProfileWhere = (
		userId: string,
		where?: Record<string, unknown>,
	): boolean => {
		if (!where) return true;
		const profile = state.profiles.find((p) => p.userId === userId);
		if (!profile) return false;
		if (where.userId && profile.userId !== where.userId) return false;
		if (where.orgId !== undefined && profile.orgId !== where.orgId)
			return false;
		if (Array.isArray(where.OR)) {
			const orMatch = where.OR.some((clause) => {
				const c = clause as {
					userId?: string;
					user?: { lineageAncestors?: { some?: { ancestorId?: string } } };
				};
				if (c.userId && profile.userId === c.userId) return true;
				const ancId = c.user?.lineageAncestors?.some?.ancestorId;
				if (
					ancId &&
					state.inviteLineages.some(
						(l) => l.ancestorId === ancId && l.descendantId === userId,
					)
				) {
					return true;
				}
				return false;
			});
			if (!orMatch) return false;
		}
		return true;
	};

	const matchesWorkspaceWhere = (
		ws: InMemoryState["workspaces"][number],
		where?: Record<string, unknown>,
	): boolean => {
		if (!where) return true;
		for (const [key, val] of Object.entries(where)) {
			if (key === "AND" && Array.isArray(val)) {
				if (
					!val.every((w) =>
						matchesWorkspaceWhere(ws, w as Record<string, unknown>),
					)
				) {
					return false;
				}
				continue;
			}
			if (key === "OR" && Array.isArray(val)) {
				if (
					!val.some((w) =>
						matchesWorkspaceWhere(ws, w as Record<string, unknown>),
					)
				) {
					return false;
				}
				continue;
			}
			if (key === "id" && ws.id !== val) return false;
			if (key === "orgId" && ws.orgId !== val) return false;
			if (key === "deletedAt" && val === null && ws.deletedAt !== null)
				return false;
			if (key === "isPersonal" && ws.isPersonal !== val) return false;
			if (
				key === "members" &&
				typeof val === "object" &&
				val !== null &&
				"some" in val
			) {
				const targetUserId = (val as { some: { userId: string } }).some.userId;
				const isMember = state.workspaceMembers.some(
					(wm) => wm.workspaceId === ws.id && wm.userId === targetUserId,
				);
				if (!isMember) return false;
			}
			if (
				key === "createdBy" &&
				typeof val === "object" &&
				val !== null &&
				"profile" in val
			) {
				if (
					!matchesProfileWhere(
						ws.createdById,
						(val as { profile: Record<string, unknown> }).profile,
					)
				) {
					return false;
				}
			}
		}
		return true;
	};

	const db = {
		profile: {
			findUnique: async ({ where }: { where: { userId: string } }) =>
				state.profiles.find((p) => p.userId === where.userId) ?? null,
		},
		user: {
			findUnique: async ({
				where,
			}: {
				where: { id?: string; email?: string };
			}) =>
				state.users.find(
					(u) =>
						(where.id ? u.id === where.id : true) &&
						(where.email ? u.email === where.email : true),
				) ?? null,
		},
		member: {
			findUnique: async ({
				where,
			}: {
				where: { userId_orgId: { userId: string; orgId: string } };
			}) =>
				state.members.find(
					(m) =>
						m.userId === where.userId_orgId.userId &&
						m.orgId === where.userId_orgId.orgId,
				) ?? null,
			findFirst: async ({
				where,
			}: {
				where: {
					userId: string;
					orgId: string;
					user?: { profile?: Record<string, unknown> };
				};
			}) =>
				state.members.find(
					(m) =>
						m.userId === where.userId &&
						m.orgId === where.orgId &&
						matchesProfileWhere(m.userId, where.user?.profile),
				) ?? null,
			count: async ({ where }: { where: { orgId: string; role: string } }) =>
				state.members.filter(
					(m) => m.orgId === where.orgId && m.role === where.role,
				).length,
			findMany: async ({
				where,
			}: {
				where: {
					orgId: string;
					user?: {
						profile?: Record<string, unknown>;
						workspaceMemberships?: { some: { workspaceId: string } };
					};
				};
			}) => {
				return state.members
					.filter((m) => {
						if (m.orgId !== where.orgId) return false;
						if (!matchesProfileWhere(m.userId, where.user?.profile)) {
							return false;
						}
						const wsId = where.user?.workspaceMemberships?.some?.workspaceId;
						if (
							wsId &&
							!state.workspaceMembers.some(
								(wm) => wm.userId === m.userId && wm.workspaceId === wsId,
							)
						) {
							return false;
						}
						return true;
					})
					.map((m) => {
						const u = state.users.find((user) => user.id === m.userId)!;
						const memberships = state.workspaceMembers
							.filter((wm) => wm.userId === m.userId)
							.map((wm) => ({
								...wm,
								workspace: state.workspaces.find(
									(w) => w.id === wm.workspaceId,
								)!,
							}));
						return {
							...m,
							user: {
								...u,
								workspaceMemberships: memberships,
							},
						};
					});
			},
			update: async ({
				where,
				data,
			}: {
				where: { userId_orgId: { userId: string; orgId: string } };
				data: { role: "SUPER_ADMIN" | "ADMIN" | "USER" };
			}) => {
				const m = state.members.find(
					(row) =>
						row.userId === where.userId_orgId.userId &&
						row.orgId === where.userId_orgId.orgId,
				)!;
				m.role = data.role;
				return m;
			},
			delete: async ({
				where,
			}: {
				where: { userId_orgId: { userId: string; orgId: string } };
			}) => {
				state.members = state.members.filter(
					(row) =>
						!(
							row.userId === where.userId_orgId.userId &&
							row.orgId === where.userId_orgId.orgId
						),
				);
			},
		},
		workspace: {
			findFirst: async ({ where }: { where: Record<string, unknown> }) =>
				state.workspaces.find((ws) => matchesWorkspaceWhere(ws, where)) ?? null,
			findMany: async ({ where }: { where: Record<string, unknown> }) =>
				state.workspaces.filter((ws) => matchesWorkspaceWhere(ws, where)),
		},
		workspaceMember: {
			deleteMany: async ({
				where,
			}: {
				where: {
					userId: string;
					workspaceId?: { in: string[] };
					workspace?: { orgId: string };
				};
			}) => {
				state.workspaceMembers = state.workspaceMembers.filter((wm) => {
					if (wm.userId !== where.userId) return true;
					if (
						where.workspaceId?.in &&
						where.workspaceId.in.includes(wm.workspaceId)
					) {
						return false;
					}
					if (where.workspace?.orgId) {
						const ws = state.workspaces.find((w) => w.id === wm.workspaceId);
						if (ws?.orgId === where.workspace.orgId) return false;
					}
					return true;
				});
			},
			createMany: async ({
				data,
			}: {
				data: Array<{ workspaceId: string; userId: string }>;
			}) => {
				for (const item of data) {
					if (
						!state.workspaceMembers.some(
							(wm) =>
								wm.workspaceId === item.workspaceId &&
								wm.userId === item.userId,
						)
					) {
						state.workspaceMembers.push({
							...item,
							createdAt: new Date(),
						});
					}
				}
			},
		},
		invitation: {
			findMany: async ({
				where,
			}: {
				where: {
					orgId?: string;
					status?: { in?: string[] };
					workspaces?: { some?: { workspaceId?: string } };
					invitedById?: string;
				};
			}) =>
				state.invitations
					.filter((inv) => {
						if (where.orgId && inv.orgId !== where.orgId) return false;
						if (where.status?.in && !where.status.in.includes(inv.status)) {
							return false;
						}
						const wsId = where.workspaces?.some?.workspaceId;
						if (
							wsId &&
							!state.invitationWorkspaces.some(
								(iw) => iw.invitationId === inv.id && iw.workspaceId === wsId,
							)
						) {
							return false;
						}
						if (where.invitedById && inv.invitedById !== where.invitedById) {
							return false;
						}
						return true;
					})
					.map((inv) => ({
						...inv,
						workspaces: state.invitationWorkspaces
							.filter((iw) => iw.invitationId === inv.id)
							.map((iw) => ({
								workspace: state.workspaces.find(
									(w) => w.id === iw.workspaceId,
								)!,
							})),
					})),
			findFirst: async ({
				where,
			}: {
				where: { id: string; orgId?: string; invitedById?: string };
			}) => {
				const inv = state.invitations.find(
					(i) =>
						i.id === where.id &&
						(where.orgId ? i.orgId === where.orgId : true) &&
						(where.invitedById ? i.invitedById === where.invitedById : true),
				);
				if (!inv) return null;
				return {
					...inv,
					workspaces: state.invitationWorkspaces
						.filter((iw) => iw.invitationId === inv.id)
						.map((iw) => ({
							workspace: state.workspaces.find((w) => w.id === iw.workspaceId)!,
						})),
				};
			},
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: Partial<InMemoryState["invitations"][number]>;
			}) => {
				const inv = state.invitations.find((i) => i.id === where.id)!;
				Object.assign(inv, data);
				return inv;
			},
		},
		session: {
			updateMany: async ({
				where,
				data,
			}: {
				where: { userId: string; activeOrganizationId: string };
				data: { activeOrganizationId: null; activeWorkspaceId: null };
			}) => {
				for (const s of state.sessions) {
					if (
						s.userId === where.userId &&
						s.activeOrganizationId === where.activeOrganizationId
					) {
						s.activeOrganizationId = data.activeOrganizationId;
						s.activeWorkspaceId = data.activeWorkspaceId;
					}
				}
			},
		},
		$transaction: async <T>(fn: (tx: PrismaClient) => Promise<T>) =>
			fn(db as unknown as PrismaClient),
	};

	return { db: db as unknown as PrismaClient, state };
}

function seedOrgState(): Partial<InMemoryState> {
	const now = new Date();
	return {
		users: [
			{ id: "sa-1", name: "Super Admin", email: "sa@acme.com", image: null },
			{
				id: "admin-1",
				name: "Admin One",
				email: "admin@acme.com",
				image: null,
			},
			{ id: "user-1", name: "User One", email: "user1@acme.com", image: null },
			{ id: "user-2", name: "User Two", email: "user2@acme.com", image: null },
		],
		profiles: [
			{ userId: "sa-1", accountType: "ORGANIZATION", orgId: "org-1" },
			{ userId: "admin-1", accountType: "ORGANIZATION", orgId: "org-1" },
			{ userId: "user-1", accountType: "ORGANIZATION", orgId: "org-1" },
			{ userId: "user-2", accountType: "ORGANIZATION", orgId: "org-1" },
		],
		inviteLineages: [
			{ ancestorId: "sa-1", descendantId: "admin-1" },
			{ ancestorId: "sa-1", descendantId: "user-1" },
			{ ancestorId: "admin-1", descendantId: "user-1" },
			{ ancestorId: "sa-1", descendantId: "user-2" },
		],
		members: [
			{ userId: "sa-1", orgId: "org-1", role: "SUPER_ADMIN", createdAt: now },
			{ userId: "admin-1", orgId: "org-1", role: "ADMIN", createdAt: now },
			{ userId: "user-1", orgId: "org-1", role: "USER", createdAt: now },
			{ userId: "user-2", orgId: "org-1", role: "USER", createdAt: now },
		],
		workspaces: [
			{
				id: "ws-1",
				name: "Growth",
				orgId: "org-1",
				createdById: "sa-1",
				isPersonal: false,
				deletedAt: null,
				createdAt: now,
			},
			{
				id: "ws-2",
				name: "Ops",
				orgId: "org-1",
				createdById: "sa-1",
				isPersonal: false,
				deletedAt: null,
				createdAt: now,
			},
		],
		workspaceMembers: [
			{ workspaceId: "ws-1", userId: "sa-1", createdAt: now },
			{ workspaceId: "ws-1", userId: "admin-1", createdAt: now },
			{ workspaceId: "ws-1", userId: "user-1", createdAt: now },
			{ workspaceId: "ws-1", userId: "user-2", createdAt: now },
			{ workspaceId: "ws-2", userId: "sa-1", createdAt: now },
		],
		invitations: [
			{
				id: "inv-1",
				email: "pending-admin@acme.com",
				type: "ORG_MEMBER",
				status: "PENDING",
				role: "USER",
				orgId: "org-1",
				invitedById: "admin-1",
				tokenHash: "hash-1",
				expiresAt: new Date(Date.now() + 86_400_000),
				acceptedAt: null,
				revokedAt: null,
				createdAt: now,
			},
			{
				id: "inv-2",
				email: "pending-sa@acme.com",
				type: "ORG_MEMBER",
				status: "PENDING",
				role: "ADMIN",
				orgId: "org-1",
				invitedById: "sa-1",
				tokenHash: "hash-2",
				expiresAt: new Date(Date.now() + 86_400_000),
				acceptedAt: null,
				revokedAt: null,
				createdAt: now,
			},
		],
		invitationWorkspaces: [
			{ invitationId: "inv-1", workspaceId: "ws-1" },
			{ invitationId: "inv-2", workspaceId: "ws-1" },
		],
		sessions: [
			{
				id: "sess-u1",
				userId: "user-1",
				activeOrganizationId: "org-1",
				activeWorkspaceId: "ws-1",
			},
		],
	};
}

describe("users management service", () => {
	it("SUPER_ADMIN lists all workspace users and pending invitations; USER gets 403", async () => {
		const { db } = makeInMemoryDb(seedOrgState());

		const saResult = await listWorkspaceUsers(db, {
			userId: "sa-1",
			activeWorkspaceId: "ws-1",
		});
		expect(new Set(saResult.users.map((u) => u.id))).toEqual(
			new Set(["sa-1", "admin-1", "user-1", "user-2"]),
		);
		expect(saResult.invitations.map((i) => i.id)).toEqual(["inv-1", "inv-2"]);

		await expect(
			listWorkspaceUsers(db, {
				userId: "user-1",
				activeWorkspaceId: "ws-1",
			}),
		).rejects.toThrow(AppError);
	});

	it("ADMIN only sees visible subtree users, own invitations, and workspaces they belong to", async () => {
		const { db } = makeInMemoryDb(seedOrgState());

		const adminResult = await listWorkspaceUsers(db, {
			userId: "admin-1",
			activeWorkspaceId: "ws-1",
		});

		expect(adminResult.users.map((u) => u.id)).toEqual(["admin-1", "user-1"]);
		expect(adminResult.invitations.map((i) => i.id)).toEqual(["inv-1"]);
		expect(adminResult.editableWorkspaces.map((w) => w.id)).toEqual(["ws-1"]);
	});

	it("SUPER_ADMIN can change user role and workspace access; ADMIN cannot change role or assign ws-2", async () => {
		const { db, state } = makeInMemoryDb(seedOrgState());

		await updateOrgUser(db, {
			actorUserId: "sa-1",
			targetUserId: "user-1",
			input: { role: "ADMIN", workspaceIds: ["ws-1", "ws-2"] },
		});

		expect(state.members.find((m) => m.userId === "user-1")?.role).toBe(
			"ADMIN",
		);
		expect(
			state.workspaceMembers
				.filter((wm) => wm.userId === "user-1")
				.map((wm) => wm.workspaceId),
		).toEqual(["ws-1", "ws-2"]);

		await expect(
			updateOrgUser(db, {
				actorUserId: "admin-1",
				targetUserId: "user-1",
				input: { role: "USER" },
			}),
		).rejects.toThrow(AppError);

		await expect(
			updateOrgUser(db, {
				actorUserId: "admin-1",
				targetUserId: "user-1",
				input: { workspaceIds: ["ws-2"] },
			}),
		).rejects.toThrow(AppError);
	});

	it("removes user from org and clears active session org/workspace", async () => {
		const { db, state } = makeInMemoryDb(seedOrgState());

		await removeOrgUser(db, {
			actorUserId: "admin-1",
			targetUserId: "user-1",
		});

		expect(state.members.some((m) => m.userId === "user-1")).toBe(false);
		expect(state.workspaceMembers.some((wm) => wm.userId === "user-1")).toBe(
			false,
		);
		expect(state.sessions[0]?.activeOrganizationId).toBeNull();
		expect(state.sessions[0]?.activeWorkspaceId).toBeNull();
	});

	it("ADMIN can resend/revoke own invitation but not another user's invitation", async () => {
		const { db, state } = makeInMemoryDb(seedOrgState());
		const sendEmail = vi.fn().mockResolvedValue(undefined);

		await resendInvitationById(
			{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
			{ actorUserId: "admin-1", invitationId: "inv-1" },
		);
		expect(sendEmail).toHaveBeenCalledTimes(1);

		await expect(
			revokeInvitationById(db, {
				actorUserId: "admin-1",
				invitationId: "inv-2",
			}),
		).rejects.toThrow(AppError);

		await revokeInvitationById(db, {
			actorUserId: "admin-1",
			invitationId: "inv-1",
		});
		expect(state.invitations.find((i) => i.id === "inv-1")?.status).toBe(
			"REVOKED",
		);
	});
});

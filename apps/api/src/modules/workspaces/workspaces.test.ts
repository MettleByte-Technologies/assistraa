import { describe, expect, it } from "vitest";
import type { PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	createWorkspace,
	deleteWorkspace,
	getWorkspaceById,
	listUserWorkspaces,
	switchActiveWorkspace,
	updateWorkspace,
} from "./workspaces.service";

interface InMemoryState {
	profiles: Array<{
		userId: string;
		accountType: "INDIVIDUAL" | "ORGANIZATION";
		orgId: string;
		invitePath: string;
	}>;
	members: Array<{
		userId: string;
		orgId: string;
		role: "SUPER_ADMIN" | "ADMIN" | "USER";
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
	}>;
	inviteLineages: Array<{
		ancestorId: string;
		descendantId: string;
	}>;
	sessions: Array<{
		id: string;
		userId: string;
		activeWorkspaceId: string | null;
	}>;
}

function makeInMemoryDb(initial: Partial<InMemoryState> = {}): {
	db: PrismaClient;
	state: InMemoryState;
} {
	const state: InMemoryState = {
		profiles: initial.profiles ?? [],
		members: initial.members ?? [],
		workspaces: initial.workspaces ?? [],
		workspaceMembers: initial.workspaceMembers ?? [],
		inviteLineages: initial.inviteLineages ?? [],
		sessions: initial.sessions ?? [],
	};

	function matchesWorkspaceWhere(
		ws: InMemoryState["workspaces"][number],
		where?: Record<string, unknown>,
	): boolean {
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
			if (key === "id") {
				if (typeof val === "object" && val !== null && "not" in val) {
					if (ws.id === (val as { not: string }).not) return false;
				} else if (ws.id !== val) {
					return false;
				}
				continue;
			}
			if (key === "deletedAt" && ws.deletedAt !== val) return false;
			if (key === "orgId" && ws.orgId !== val) return false;
			if (key === "isPersonal" && ws.isPersonal !== val) return false;
			if (key === "members" && typeof val === "object" && val !== null) {
				const some = (val as { some?: { userId?: string } }).some;
				if (some?.userId) {
					const hasMember = state.workspaceMembers.some(
						(wm) => wm.workspaceId === ws.id && wm.userId === some.userId,
					);
					if (!hasMember) return false;
				}
				continue;
			}
			if (key === "createdBy" && typeof val === "object" && val !== null) {
				const cb = val as {
					lineageAncestors?: { some?: { ancestorId?: string } };
				};
				const ancestorId = cb.lineageAncestors?.some?.ancestorId;
				if (ancestorId) {
					const hasLineage = state.inviteLineages.some(
						(l) =>
							l.ancestorId === ancestorId && l.descendantId === ws.createdById,
					);
					if (!hasLineage) return false;
				}
			}
		}
		return true;
	}

	const db: Record<string, unknown> = {
		profile: {
			findUnique: async ({ where }: { where: { userId: string } }) =>
				state.profiles.find((p) => p.userId === where.userId) ?? null,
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
		},
		workspace: {
			findMany: async ({ where }: { where?: Record<string, unknown> }) =>
				state.workspaces
					.filter((ws) => matchesWorkspaceWhere(ws, where))
					.map((ws) => ({
						...ws,
						_count: {
							members: state.workspaceMembers.filter(
								(wm) => wm.workspaceId === ws.id,
							).length,
						},
					})),
			findFirst: async ({ where }: { where?: Record<string, unknown> }) =>
				state.workspaces.find((ws) => matchesWorkspaceWhere(ws, where)) ?? null,
			create: async ({
				data,
			}: {
				data: {
					name: string;
					orgId: string;
					createdById: string;
					isPersonal: boolean;
				};
			}) => {
				const created = {
					id: `ws-${state.workspaces.length + 1}`,
					...data,
					deletedAt: null,
					createdAt: new Date(),
				};
				state.workspaces.push(created);
				return created;
			},
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: Partial<{ name: string; deletedAt: Date | null }>;
			}) => {
				const ws = state.workspaces.find((w) => w.id === where.id);
				if (!ws) throw new Error("Workspace not found");
				Object.assign(ws, data);
				return ws;
			},
		},
		workspaceMember: {
			create: async ({
				data,
			}: {
				data: { workspaceId: string; userId: string };
			}) => {
				state.workspaceMembers.push(data);
				return data;
			},
		},
		session: {
			findMany: async ({ where }: { where: { activeWorkspaceId: string } }) =>
				state.sessions.filter(
					(s) => s.activeWorkspaceId === where.activeWorkspaceId,
				),
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: { activeWorkspaceId: string | null };
			}) => {
				const session = state.sessions.find((s) => s.id === where.id);
				if (session) session.activeWorkspaceId = data.activeWorkspaceId;
				return session;
			},
			updateMany: async ({
				where,
				data,
			}: {
				where: { userId: string; activeWorkspaceId: string };
				data: { activeWorkspaceId: string | null };
			}) => {
				let count = 0;
				for (const s of state.sessions) {
					if (
						s.userId === where.userId &&
						s.activeWorkspaceId === where.activeWorkspaceId
					) {
						s.activeWorkspaceId = data.activeWorkspaceId;
						count++;
					}
				}
				return { count };
			},
		},
		$transaction: async <T>(fn: (tx: typeof db) => Promise<T>) => fn(db),
	};

	return { db: db as unknown as PrismaClient, state };
}

describe("workspaces.service", () => {
	it("rejects workspace creation for INDIVIDUAL accounts", async () => {
		const { db } = makeInMemoryDb({
			profiles: [
				{
					userId: "user-1",
					accountType: "INDIVIDUAL",
					orgId: "org-1",
					invitePath: "/user-1/",
				},
			],
			members: [{ userId: "user-1", orgId: "org-1", role: "SUPER_ADMIN" }],
		});

		await expect(
			createWorkspace(db, {
				userId: "user-1",
				authSessionId: "sess-1",
				input: { name: "Second Workspace" },
			}),
		).rejects.toThrow(AppError);
	});

	it("isolates sibling Admins so they do not see each other's invited users' personal workspaces", async () => {
		const { db } = makeInMemoryDb({
			profiles: [
				{
					userId: "sa-1",
					accountType: "ORGANIZATION",
					orgId: "org-1",
					invitePath: "/sa-1/",
				},
				{
					userId: "admin-a",
					accountType: "ORGANIZATION",
					orgId: "org-1",
					invitePath: "/sa-1/admin-a/",
				},
				{
					userId: "admin-b",
					accountType: "ORGANIZATION",
					orgId: "org-1",
					invitePath: "/sa-1/admin-b/",
				},
				{
					userId: "user-a1",
					accountType: "ORGANIZATION",
					orgId: "org-1",
					invitePath: "/sa-1/admin-a/user-a1/",
				},
				{
					userId: "user-b1",
					accountType: "ORGANIZATION",
					orgId: "org-1",
					invitePath: "/sa-1/admin-b/user-b1/",
				},
			],
			members: [
				{ userId: "sa-1", orgId: "org-1", role: "SUPER_ADMIN" },
				{ userId: "admin-a", orgId: "org-1", role: "ADMIN" },
				{ userId: "admin-b", orgId: "org-1", role: "ADMIN" },
				{ userId: "user-a1", orgId: "org-1", role: "USER" },
				{ userId: "user-b1", orgId: "org-1", role: "USER" },
			],
			workspaces: [
				{
					id: "ws-shared",
					name: "Shared",
					orgId: "org-1",
					createdById: "sa-1",
					isPersonal: false,
					deletedAt: null,
					createdAt: new Date("2026-01-01"),
				},
				{
					id: "ws-personal-a1",
					name: "A1 Personal",
					orgId: "org-1",
					createdById: "user-a1",
					isPersonal: true,
					deletedAt: null,
					createdAt: new Date("2026-01-02"),
				},
				{
					id: "ws-personal-b1",
					name: "B1 Personal",
					orgId: "org-1",
					createdById: "user-b1",
					isPersonal: true,
					deletedAt: null,
					createdAt: new Date("2026-01-03"),
				},
			],
			workspaceMembers: [
				{ workspaceId: "ws-shared", userId: "admin-a" },
				{ workspaceId: "ws-shared", userId: "admin-b" },
				{ workspaceId: "ws-personal-a1", userId: "user-a1" },
				{ workspaceId: "ws-personal-b1", userId: "user-b1" },
			],
			inviteLineages: [
				{ ancestorId: "sa-1", descendantId: "admin-a" },
				{ ancestorId: "sa-1", descendantId: "admin-b" },
				{ ancestorId: "sa-1", descendantId: "user-a1" },
				{ ancestorId: "admin-a", descendantId: "user-a1" },
				{ ancestorId: "sa-1", descendantId: "user-b1" },
				{ ancestorId: "admin-b", descendantId: "user-b1" },
			],
		});

		const adminAVisible = await listUserWorkspaces(db, "admin-a");
		expect(adminAVisible.canCreateWorkspace).toBe(true);
		expect(adminAVisible.workspaces.map((w) => w.id)).toEqual([
			"ws-shared",
			"ws-personal-a1",
		]);
		expect(adminAVisible.workspaces[0]?.permissions).toEqual({
			canEdit: true,
			canDelete: true,
		});

		// Hide, don't reveal: admin-a gets 404 for admin-b's invited user's workspace
		await expect(
			getWorkspaceById(db, {
				userId: "admin-a",
				workspaceId: "ws-personal-b1",
			}),
		).rejects.toMatchObject({ status: 404 });

		// SUPER_ADMIN sees all org workspaces
		const saVisible = await listUserWorkspaces(db, "sa-1");
		expect(saVisible.canCreateWorkspace).toBe(true);
		expect(saVisible.workspaces.map((w) => w.id)).toEqual([
			"ws-shared",
			"ws-personal-a1",
			"ws-personal-b1",
		]);
		expect(saVisible.workspaces[0]?.memberCount).toBe(2);
		expect(saVisible.workspaces[1]?.permissions).toEqual({
			canEdit: true,
			canDelete: false,
		});
	});

	it("allows USER to edit own workspace, rejects editing others' with 403, and returns 404 for hidden", async () => {
		const { db } = makeInMemoryDb({
			profiles: [
				{
					userId: "u-1",
					accountType: "ORGANIZATION",
					orgId: "org-1",
					invitePath: "/sa-1/u-1/",
				},
			],
			members: [{ userId: "u-1", orgId: "org-1", role: "USER" }],
			workspaces: [
				{
					id: "ws-own",
					name: "Own",
					orgId: "org-1",
					createdById: "u-1",
					isPersonal: true,
					deletedAt: null,
					createdAt: new Date(),
				},
				{
					id: "ws-team",
					name: "Team",
					orgId: "org-1",
					createdById: "sa-1",
					isPersonal: false,
					deletedAt: null,
					createdAt: new Date(),
				},
				{
					id: "ws-hidden",
					name: "Hidden",
					orgId: "org-1",
					createdById: "sa-1",
					isPersonal: false,
					deletedAt: null,
					createdAt: new Date(),
				},
			],
			workspaceMembers: [
				{ workspaceId: "ws-own", userId: "u-1" },
				{ workspaceId: "ws-team", userId: "u-1" },
			],
		});

		const updated = await updateWorkspace(db, {
			userId: "u-1",
			workspaceId: "ws-own",
			input: { name: "Renamed" },
		});
		expect(updated.name).toBe("Renamed");

		await expect(
			updateWorkspace(db, {
				userId: "u-1",
				workspaceId: "ws-team",
				input: { name: "Nope" },
			}),
		).rejects.toMatchObject({ status: 403 });

		await expect(
			updateWorkspace(db, {
				userId: "u-1",
				workspaceId: "ws-hidden",
				input: { name: "Hidden" },
			}),
		).rejects.toMatchObject({ status: 404 });
	});

	it("soft-deletes non-personal workspace, moves affected sessions to default workspace, and blocks personal delete", async () => {
		const { db, state } = makeInMemoryDb({
			profiles: [
				{
					userId: "sa-1",
					accountType: "ORGANIZATION",
					orgId: "org-1",
					invitePath: "/sa-1/",
				},
			],
			members: [{ userId: "sa-1", orgId: "org-1", role: "SUPER_ADMIN" }],
			workspaces: [
				{
					id: "ws-personal",
					name: "Personal",
					orgId: "org-1",
					createdById: "sa-1",
					isPersonal: true,
					deletedAt: null,
					createdAt: new Date("2026-01-01"),
				},
				{
					id: "ws-project",
					name: "Project",
					orgId: "org-1",
					createdById: "sa-1",
					isPersonal: false,
					deletedAt: null,
					createdAt: new Date("2026-01-02"),
				},
			],
			workspaceMembers: [
				{ workspaceId: "ws-personal", userId: "sa-1" },
				{ workspaceId: "ws-project", userId: "sa-1" },
			],
			sessions: [
				{ id: "sess-1", userId: "sa-1", activeWorkspaceId: "ws-project" },
			],
		});

		await expect(
			deleteWorkspace(db, { userId: "sa-1", workspaceId: "ws-personal" }),
		).rejects.toMatchObject({ status: 403 });

		const res = await deleteWorkspace(db, {
			userId: "sa-1",
			workspaceId: "ws-project",
		});
		expect(res.deleted).toBe(true);
		expect(res.deletedAt).toBeInstanceOf(Date);
		expect(state.sessions[0]?.activeWorkspaceId).toBe("ws-personal");

		// Deleted workspace is no longer visible
		await expect(
			getWorkspaceById(db, { userId: "sa-1", workspaceId: "ws-project" }),
		).rejects.toMatchObject({ status: 404 });
	});

	it("switches active workspace for visible workspaces and returns 404 for hidden workspaces", async () => {
		const { db, state } = makeInMemoryDb({
			profiles: [
				{
					userId: "u-1",
					accountType: "ORGANIZATION",
					orgId: "org-1",
					invitePath: "/sa-1/u-1/",
				},
			],
			members: [{ userId: "u-1", orgId: "org-1", role: "USER" }],
			workspaces: [
				{
					id: "ws-1",
					name: "Workspace 1",
					orgId: "org-1",
					createdById: "u-1",
					isPersonal: true,
					deletedAt: null,
					createdAt: new Date(),
				},
				{
					id: "ws-2",
					name: "Workspace 2",
					orgId: "org-1",
					createdById: "sa-1",
					isPersonal: false,
					deletedAt: null,
					createdAt: new Date(),
				},
			],
			workspaceMembers: [{ workspaceId: "ws-1", userId: "u-1" }],
			sessions: [{ id: "sess-1", userId: "u-1", activeWorkspaceId: "ws-1" }],
		});

		await expect(
			switchActiveWorkspace(db, {
				userId: "u-1",
				authSessionId: "sess-1",
				workspaceId: "ws-2",
			}),
		).rejects.toMatchObject({ status: 404 });

		const switched = await switchActiveWorkspace(db, {
			userId: "u-1",
			authSessionId: "sess-1",
			workspaceId: "ws-1",
		});
		expect(switched).toEqual({ activeWorkspaceId: "ws-1" });
		expect(state.sessions[0]?.activeWorkspaceId).toBe("ws-1");
	});
});

import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../../generated/prisma/client";
import { completeOnboarding } from "./users.service";

function makeOnboardingDb() {
	const state = {
		users: [
			{
				id: "invitee-1",
				email: "invitee@acme.com",
				name: "Invitee",
			},
		],
		profiles: [] as Array<Record<string, unknown>>,
		organizations: [] as Array<Record<string, unknown>>,
		members: [] as Array<Record<string, unknown>>,
		workspaces: [
			{
				id: "ws-org",
				name: "Growth",
				orgId: "org-1",
				createdById: "admin-1",
				isPersonal: false,
				deletedAt: null,
			},
			{
				id: "ws-ind",
				name: "Solo WS",
				orgId: null,
				createdById: "ind-1",
				isPersonal: true,
				deletedAt: null,
			},
		] as Array<Record<string, unknown>>,
		workspaceMembers: [] as Array<Record<string, unknown>>,
		inviteLineages: [{ ancestorId: "sa-1", descendantId: "admin-1" }] as Array<{
			ancestorId: string;
			descendantId: string;
		}>,
		invitations: [] as Array<Record<string, unknown>>,
		sessions: [
			{
				id: "sess-1",
				userId: "invitee-1",
				activeOrganizationId: null as string | null,
				activeWorkspaceId: null as string | null,
			},
		],
	};

	const db = {
		user: {
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: { name: string };
			}) => {
				const u = state.users.find((x) => x.id === where.id);
				if (u) u.name = data.name;
				return u;
			},
		},
		profile: {
			findUnique: async ({ where }: { where: { userId: string } }) =>
				state.profiles.find((p) => p.userId === where.userId) ?? null,
			create: async ({ data }: { data: Record<string, unknown> }) => {
				state.profiles.push(data);
				return data;
			},
		},
		organization: {
			create: async ({ data }: { data: Record<string, unknown> }) => {
				const org = { id: `org-${state.organizations.length + 2}`, ...data };
				state.organizations.push(org);
				return org;
			},
		},
		member: {
			create: async ({ data }: { data: Record<string, unknown> }) => {
				state.members.push(data);
				return data;
			},
		},
		inviteLineage: {
			findMany: async ({ where }: { where: { descendantId: string } }) =>
				state.inviteLineages.filter(
					(l) => l.descendantId === where.descendantId,
				),
			createMany: async ({
				data,
			}: {
				data: Array<{ ancestorId: string; descendantId: string }>;
			}) => {
				for (const row of data) {
					if (
						!state.inviteLineages.some(
							(l) =>
								l.ancestorId === row.ancestorId &&
								l.descendantId === row.descendantId,
						)
					) {
						state.inviteLineages.push(row);
					}
				}
			},
		},
		workspace: {
			create: async ({ data }: { data: Record<string, unknown> }) => {
				const ws = {
					id: `ws-personal-${state.workspaces.length + 1}`,
					deletedAt: null,
					...data,
				};
				state.workspaces.push(ws);
				return ws;
			},
		},
		workspaceMember: {
			create: async ({ data }: { data: Record<string, unknown> }) => {
				state.workspaceMembers.push(data);
				return data;
			},
			createMany: async ({
				data,
			}: {
				data: Array<Record<string, unknown>>;
			}) => {
				for (const item of data) {
					state.workspaceMembers.push(item);
				}
			},
		},
		invitation: {
			findFirst: async ({ where }: { where: Record<string, unknown> }) => {
				const now = new Date();
				return (
					state.invitations.find(
						(inv) =>
							inv.invitedUserId === where.invitedUserId &&
							inv.status === where.status &&
							inv.acceptedAt === null &&
							inv.revokedAt === null &&
							(inv.expiresAt as Date) > now,
					) ?? null
				);
			},
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: Record<string, unknown>;
			}) => {
				const inv = state.invitations.find((i) => i.id === where.id);
				if (inv) Object.assign(inv, data);
				return inv;
			},
		},
		session: {
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: {
					activeOrganizationId: string | null;
					activeWorkspaceId: string | null;
				};
			}) => {
				const s = state.sessions.find((x) => x.id === where.id);
				if (s) {
					s.activeOrganizationId = data.activeOrganizationId;
					s.activeWorkspaceId = data.activeWorkspaceId;
				}
				return s;
			},
		},
		$transaction: async <T>(fn: (tx: PrismaClient) => Promise<T>) =>
			fn(db as unknown as PrismaClient),
	};

	return { db: db as unknown as PrismaClient, state };
}

describe("completeOnboarding in invite mode (Step 4)", () => {
	it("ORG_MEMBER: creates ORGANIZATION profile, Member, InviteLineage, personal & invited workspaces, and marks invite ACCEPTED", async () => {
		const { db, state } = makeOnboardingDb();
		const sendWelcomeEmail = vi.fn().mockResolvedValue(undefined);
		state.invitations.push({
			id: "inv-org",
			email: "invitee@acme.com",
			type: "ORG_MEMBER",
			status: "PENDING",
			role: "ADMIN",
			orgId: "org-1",
			invitedById: "admin-1",
			invitedUserId: "invitee-1",
			expiresAt: new Date(Date.now() + 86_400_000),
			acceptedAt: null,
			revokedAt: null,
			workspaces: [{ workspace: { id: "ws-org", deletedAt: null } }],
		});

		const result = await completeOnboarding(
			{ db, mailer: { sendWelcomeEmail } },
			{
				authUser: {
					id: "invitee-1",
					email: "invitee@acme.com",
					name: "Invitee",
					emailVerified: true,
				},
				authSessionId: "sess-1",
				rawInput: {
					firstName: "Jane",
					lastName: "Doe",
					jobRole: "product-manager",
					industry: "technology",
				},
			},
		);

		expect(result.organizationId).toBe("org-1");
		expect(result.workspaceId).toBe("ws-org");
		expect(state.profiles[0]).toMatchObject({
			accountType: "ORGANIZATION",
			orgId: "org-1",
		});
		expect(state.members).toEqual([
			{ userId: "invitee-1", orgId: "org-1", role: "ADMIN" },
		]);
		// InviteLineage includes both admin-1 and sa-1
		expect(
			state.inviteLineages.filter((l) => l.descendantId === "invitee-1"),
		).toEqual([
			{ ancestorId: "admin-1", descendantId: "invitee-1" },
			{ ancestorId: "sa-1", descendantId: "invitee-1" },
		]);
		expect(state.workspaceMembers).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					workspaceId: "ws-org",
					userId: "invitee-1",
					role: null,
				}),
			]),
		);
		expect(state.invitations[0]?.status).toBe("ACCEPTED");
		expect(sendWelcomeEmail).toHaveBeenCalledWith(
			"invitee@acme.com",
			"Jane Doe",
		);
	});

	it("WORKSPACE_GUEST: creates INDIVIDUAL profile (orgId null), no Member/InviteLineage, and sets WorkspaceMember.role", async () => {
		const { db, state } = makeOnboardingDb();
		const sendWelcomeEmail = vi.fn().mockResolvedValue(undefined);
		state.invitations.push({
			id: "inv-guest",
			email: "invitee@acme.com",
			type: "WORKSPACE_GUEST",
			status: "PENDING",
			role: "ADMIN",
			orgId: null,
			invitedById: "ind-1",
			invitedUserId: "invitee-1",
			expiresAt: new Date(Date.now() + 86_400_000),
			acceptedAt: null,
			revokedAt: null,
			workspaces: [{ workspace: { id: "ws-ind", deletedAt: null } }],
		});

		const result = await completeOnboarding(
			{ db, mailer: { sendWelcomeEmail } },
			{
				authUser: {
					id: "invitee-1",
					email: "invitee@acme.com",
					name: "Invitee",
					emailVerified: true,
				},
				authSessionId: "sess-1",
				rawInput: {
					firstName: "Sam",
					lastName: "Guest",
					jobRole: "product-manager",
					industry: "technology",
				},
			},
		);

		expect(result.organizationId).toBeNull();
		expect(result.workspaceId).toBe("ws-ind");
		expect(state.profiles[0]).toMatchObject({
			accountType: "INDIVIDUAL",
			orgId: null,
		});
		expect(state.members).toHaveLength(0);
		expect(
			state.inviteLineages.filter((l) => l.descendantId === "invitee-1"),
		).toHaveLength(0);
		expect(state.workspaceMembers).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					workspaceId: "ws-ind",
					userId: "invitee-1",
					role: "ADMIN",
				}),
			]),
		);
		expect(state.invitations[0]?.status).toBe("ACCEPTED");
	});

	it("falls back to normal onboarding if invitation was revoked after signup", async () => {
		const { db, state } = makeOnboardingDb();
		const sendWelcomeEmail = vi.fn().mockResolvedValue(undefined);
		state.invitations.push({
			id: "inv-revoked",
			email: "invitee@acme.com",
			type: "ORG_MEMBER",
			status: "REVOKED",
			role: "ADMIN",
			orgId: "org-1",
			invitedById: "admin-1",
			invitedUserId: "invitee-1",
			expiresAt: new Date(Date.now() + 86_400_000),
			acceptedAt: null,
			revokedAt: new Date(),
			workspaces: [{ workspace: { id: "ws-org", deletedAt: null } }],
		});

		const result = await completeOnboarding(
			{ db, mailer: { sendWelcomeEmail } },
			{
				authUser: {
					id: "invitee-1",
					email: "invitee@acme.com",
					name: "Invitee",
					emailVerified: true,
				},
				authSessionId: "sess-1",
				rawInput: {
					accountType: "INDIVIDUAL",
					firstName: "Fallback",
					lastName: "User",
					jobRole: "product-manager",
					industry: "technology",
				},
			},
		);

		expect(result.organizationId).toBeNull();
		expect(state.profiles[0]).toMatchObject({
			accountType: "INDIVIDUAL",
			orgId: null,
		});
	});
});

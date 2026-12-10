import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	createBatchWorkspaceInvitations,
	createWorkspaceInvitation,
	hashInviteToken,
	lookupInvitationByToken,
	resendInvitationById,
	revokeInvitationById,
} from "./invitations.service";

interface InvitationTestState {
	organizations: Array<{ id: string; name: string }>;
	users: Array<{ id: string; email: string; name: string }>;
	profiles: Array<{
		userId: string;
		accountType: "INDIVIDUAL" | "ORGANIZATION";
		orgId: string | null;
	}>;
	members: Array<{
		userId: string;
		orgId: string;
		role: "SUPER_ADMIN" | "ADMIN" | "USER";
	}>;
	workspaces: Array<{
		id: string;
		name: string;
		orgId: string | null;
		createdById: string;
		isPersonal: boolean;
		deletedAt: Date | null;
	}>;
	workspaceMembers: Array<{
		workspaceId: string;
		userId: string;
		role: "SUPER_ADMIN" | "ADMIN" | "USER" | null;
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
}

function makeInvitationsDb(initial: Partial<InvitationTestState> = {}) {
	const state: InvitationTestState = {
		organizations: initial.organizations ?? [],
		users: initial.users ?? [],
		profiles: initial.profiles ?? [],
		members: initial.members ?? [],
		workspaces: initial.workspaces ?? [],
		workspaceMembers: initial.workspaceMembers ?? [],
		invitations: initial.invitations ?? [],
		invitationWorkspaces: initial.invitationWorkspaces ?? [],
	};

	const matchesWorkspaceWhere = (
		ws: InvitationTestState["workspaces"][number],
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
			if (key === "id") {
				if (typeof val === "object" && val !== null && "in" in val) {
					if (!(val as { in: string[] }).in.includes(ws.id)) return false;
				} else if (ws.id !== val) {
					return false;
				}
				continue;
			}
			if (key === "orgId" && ws.orgId !== val) return false;
			if (key === "deletedAt" && val === null && ws.deletedAt !== null) {
				return false;
			}
			if (
				key === "members" &&
				typeof val === "object" &&
				val !== null &&
				"some" in val
			) {
				const uid = (val as { some: { userId: string } }).some.userId;
				if (
					!state.workspaceMembers.some(
						(wm) => wm.workspaceId === ws.id && wm.userId === uid,
					)
				) {
					return false;
				}
			}
		}
		return true;
	};

	const db: Record<string, unknown> = {
		user: {
			findUnique: async ({
				where,
			}: {
				where: { id?: string; email?: string };
			}) =>
				state.users.find((u) =>
					where.id ? u.id === where.id : u.email === where.email,
				) ?? null,
		},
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
				state.workspaces.filter((ws) => matchesWorkspaceWhere(ws, where)),
		},
		workspaceMember: {
			findUnique: async ({
				where,
			}: {
				where: { workspaceId_userId: { workspaceId: string; userId: string } };
			}) =>
				state.workspaceMembers.find(
					(wm) =>
						wm.workspaceId === where.workspaceId_userId.workspaceId &&
						wm.userId === where.workspaceId_userId.userId,
				) ?? null,
		},
		invitation: {
			count: async ({
				where,
			}: {
				where: { invitedById: string; createdAt?: { gte: Date } };
			}) =>
				state.invitations.filter(
					(inv) =>
						inv.invitedById === where.invitedById &&
						(!where.createdAt || inv.createdAt >= where.createdAt.gte),
				).length,
			updateMany: async ({
				where,
				data,
			}: {
				where: { email: string; status: string };
				data: { status: "REVOKED"; revokedAt: Date };
			}) => {
				for (const inv of state.invitations) {
					if (inv.email === where.email && inv.status === where.status) {
						inv.status = data.status;
						inv.revokedAt = data.revokedAt;
					}
				}
			},
			create: async ({
				data,
			}: {
				data: {
					email: string;
					type: "ORG_MEMBER" | "WORKSPACE_GUEST";
					status: "PENDING";
					role: "SUPER_ADMIN" | "ADMIN" | "USER";
					orgId: string | null;
					invitedById: string;
					tokenHash: string;
					expiresAt: Date;
					workspaces: { create: Array<{ workspaceId: string }> };
				};
			}) => {
				const id = `inv-${state.invitations.length + 1}`;
				const row = {
					id,
					email: data.email,
					type: data.type,
					status: data.status,
					role: data.role,
					orgId: data.orgId,
					invitedById: data.invitedById,
					tokenHash: data.tokenHash,
					expiresAt: data.expiresAt,
					acceptedAt: null,
					revokedAt: null,
					createdAt: new Date(),
				};
				state.invitations.push(row);
				for (const ws of data.workspaces.create) {
					state.invitationWorkspaces.push({
						invitationId: id,
						workspaceId: ws.workspaceId,
					});
				}
				return row;
			},
			findUnique: async ({ where }: { where: { tokenHash: string } }) => {
				const inv = state.invitations.find(
					(i) => i.tokenHash === where.tokenHash,
				);
				if (!inv) return null;
				const inviter = state.users.find((u) => u.id === inv.invitedById);
				const org = inv.orgId
					? state.organizations.find((o) => o.id === inv.orgId)
					: null;
				return {
					...inv,
					invitedBy: { name: inviter?.name ?? "Unknown" },
					org: org ? { name: org.name } : null,
				};
			},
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
				data: Partial<InvitationTestState["invitations"][number]>;
			}) => {
				const inv = state.invitations.find((i) => i.id === where.id)!;
				Object.assign(inv, data);
				return inv;
			},
		},
		$transaction: async <T>(fn: (tx: typeof db) => Promise<T>) => fn(db),
	};

	return { db: db as unknown as PrismaClient, state };
}

describe("invitations service (Step 2)", () => {
	it("rejects inviting an email that already has an Assistra account with 409", async () => {
		const { db } = makeInvitationsDb({
			users: [
				{ id: "sa-1", email: "sa@acme.com", name: "Super Admin" },
				{ id: "existing-1", email: "alice@acme.com", name: "Alice" },
			],
			profiles: [
				{ userId: "sa-1", accountType: "ORGANIZATION", orgId: "org-1" },
			],
			members: [{ userId: "sa-1", orgId: "org-1", role: "SUPER_ADMIN" }],
			workspaces: [
				{
					id: "ws-1",
					name: "Growth",
					orgId: "org-1",
					createdById: "sa-1",
					isPersonal: false,
					deletedAt: null,
				},
			],
		});
		const sendEmail = vi.fn().mockResolvedValue(undefined);

		await expect(
			createBatchWorkspaceInvitations(
				{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
				{
					userId: "sa-1",
					input: {
						email: "ALICE@acme.com",
						role: "USER",
						workspaceIds: ["ws-1"],
					},
				},
			),
		).rejects.toMatchObject({ status: 409 });
		expect(sendEmail).not.toHaveBeenCalled();
	});

	it("sets ORG_MEMBER vs WORKSPACE_GUEST from inviter accountType and sends /signup?invite= link", async () => {
		const { db, state } = makeInvitationsDb({
			users: [
				{ id: "sa-1", email: "sa@acme.com", name: "Org Owner" },
				{ id: "ind-1", email: "ind@solo.com", name: "Solo Owner" },
			],
			profiles: [
				{ userId: "sa-1", accountType: "ORGANIZATION", orgId: "org-1" },
				{ userId: "ind-1", accountType: "INDIVIDUAL", orgId: null },
			],
			members: [{ userId: "sa-1", orgId: "org-1", role: "SUPER_ADMIN" }],
			workspaces: [
				{
					id: "ws-org",
					name: "Growth",
					orgId: "org-1",
					createdById: "sa-1",
					isPersonal: false,
					deletedAt: null,
				},
				{
					id: "ws-ind",
					name: "SO's workspace",
					orgId: null,
					createdById: "ind-1",
					isPersonal: true,
					deletedAt: null,
				},
			],
			workspaceMembers: [
				{ workspaceId: "ws-ind", userId: "ind-1", role: "SUPER_ADMIN" },
			],
		});
		const sendEmail = vi.fn().mockResolvedValue(undefined);

		const orgInvite = await createWorkspaceInvitation(
			{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
			{
				userId: "sa-1",
				workspaceId: "ws-org",
				input: { email: "neworg@acme.com", role: "ADMIN" },
			},
		);
		expect(orgInvite.invitation.type).toBe("ORG_MEMBER");
		expect(sendEmail).toHaveBeenLastCalledWith(
			"neworg@acme.com",
			expect.objectContaining({
				actionUrl: expect.stringContaining(`/signup?invite=${orgInvite.token}`),
			}),
		);

		const guestInvite = await createWorkspaceInvitation(
			{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
			{
				userId: "ind-1",
				workspaceId: "ws-ind",
				input: { email: "guest@solo.com", role: "ADMIN" },
			},
		);
		expect(guestInvite.invitation.type).toBe("WORKSPACE_GUEST");
		expect(state.invitations).toHaveLength(2);
	});

	it("revokes existing PENDING invite for same email and enforces 20/hour DB rate limit", async () => {
		const { db, state } = makeInvitationsDb({
			users: [{ id: "sa-1", email: "sa@acme.com", name: "Org Owner" }],
			profiles: [
				{ userId: "sa-1", accountType: "ORGANIZATION", orgId: "org-1" },
			],
			members: [{ userId: "sa-1", orgId: "org-1", role: "SUPER_ADMIN" }],
			workspaces: [
				{
					id: "ws-1",
					name: "Growth",
					orgId: "org-1",
					createdById: "sa-1",
					isPersonal: false,
					deletedAt: null,
				},
			],
		});
		const sendEmail = vi.fn().mockResolvedValue(undefined);

		await createWorkspaceInvitation(
			{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
			{
				userId: "sa-1",
				workspaceId: "ws-1",
				input: { email: "dup@acme.com", role: "USER" },
			},
		);
		await createWorkspaceInvitation(
			{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
			{
				userId: "sa-1",
				workspaceId: "ws-1",
				input: { email: "dup@acme.com", role: "ADMIN" },
			},
		);

		expect(state.invitations[0]?.status).toBe("REVOKED");
		expect(state.invitations[1]?.status).toBe("PENDING");

		// Seed up to 20 recent invites total
		for (let i = state.invitations.length; i < 20; i++) {
			state.invitations.push({
				id: `seed-${i}`,
				email: `u${i}@acme.com`,
				type: "ORG_MEMBER",
				status: "PENDING",
				role: "USER",
				orgId: "org-1",
				invitedById: "sa-1",
				tokenHash: `h-${i}`,
				expiresAt: new Date(Date.now() + 86_400_000),
				acceptedAt: null,
				revokedAt: null,
				createdAt: new Date(),
			});
		}

		await expect(
			createWorkspaceInvitation(
				{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
				{
					userId: "sa-1",
					workspaceId: "ws-1",
					input: { email: "overlimit@acme.com", role: "USER" },
				},
			),
		).rejects.toMatchObject({ status: 429 });
	});

	it("prevents INDIVIDUAL guest (even ADMIN) from inviting into owner workspace", async () => {
		const { db } = makeInvitationsDb({
			users: [{ id: "guest-1", email: "guest@solo.com", name: "Guest" }],
			profiles: [{ userId: "guest-1", accountType: "INDIVIDUAL", orgId: null }],
			workspaces: [
				{
					id: "ws-ind",
					name: "Owner WS",
					orgId: null,
					createdById: "owner-1",
					isPersonal: true,
					deletedAt: null,
				},
			],
			workspaceMembers: [
				{ workspaceId: "ws-ind", userId: "guest-1", role: "ADMIN" },
			],
		});
		const sendEmail = vi.fn().mockResolvedValue(undefined);

		await expect(
			createWorkspaceInvitation(
				{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
				{
					userId: "guest-1",
					workspaceId: "ws-ind",
					input: { email: "other@solo.com", role: "USER" },
				},
			),
		).rejects.toBeInstanceOf(AppError);
	});

	it("resend rotates tokenHash (invalidating old token) and revoke marks REVOKED", async () => {
		const { db, state } = makeInvitationsDb({
			users: [{ id: "admin-1", email: "admin@acme.com", name: "Admin" }],
			profiles: [
				{ userId: "admin-1", accountType: "ORGANIZATION", orgId: "org-1" },
			],
			members: [{ userId: "admin-1", orgId: "org-1", role: "ADMIN" }],
			workspaces: [
				{
					id: "ws-1",
					name: "Growth",
					orgId: "org-1",
					createdById: "sa-1",
					isPersonal: false,
					deletedAt: null,
				},
			],
			invitations: [
				{
					id: "inv-1",
					email: "invitee@acme.com",
					type: "ORG_MEMBER",
					status: "PENDING",
					role: "USER",
					orgId: "org-1",
					invitedById: "admin-1",
					tokenHash: hashInviteToken("old-token"),
					expiresAt: new Date(Date.now() + 86_400_000),
					acceptedAt: null,
					revokedAt: null,
					createdAt: new Date(),
				},
			],
			invitationWorkspaces: [{ invitationId: "inv-1", workspaceId: "ws-1" }],
		});
		const sendEmail = vi.fn().mockResolvedValue(undefined);

		const resent = await resendInvitationById(
			{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
			{ actorUserId: "admin-1", invitationId: "inv-1" },
		);
		expect(resent.token).not.toBe("old-token");
		expect(state.invitations[0]?.tokenHash).toBe(hashInviteToken(resent.token));

		const revoked = await revokeInvitationById(db, {
			actorUserId: "admin-1",
			invitationId: "inv-1",
		});
		expect(revoked.status).toBe("REVOKED");
		expect(state.invitations[0]?.revokedAt).not.toBeNull();
	});

	it("lookupInvitationByToken returns invite details and rejects invalid/expired/revoked/used tokens with generic 400", async () => {
		const { db } = makeInvitationsDb({
			organizations: [{ id: "org-1", name: "Acme Corp" }],
			users: [{ id: "sa-1", email: "sa@acme.com", name: "Sarah Owner" }],
			invitations: [
				{
					id: "inv-valid",
					email: "new@acme.com",
					type: "ORG_MEMBER",
					status: "PENDING",
					role: "ADMIN",
					orgId: "org-1",
					invitedById: "sa-1",
					tokenHash: hashInviteToken("valid-token"),
					expiresAt: new Date(Date.now() + 86_400_000),
					acceptedAt: null,
					revokedAt: null,
					createdAt: new Date(),
				},
				{
					id: "inv-expired",
					email: "exp@acme.com",
					type: "ORG_MEMBER",
					status: "PENDING",
					role: "USER",
					orgId: "org-1",
					invitedById: "sa-1",
					tokenHash: hashInviteToken("expired-token"),
					expiresAt: new Date(Date.now() - 1000),
					acceptedAt: null,
					revokedAt: null,
					createdAt: new Date(),
				},
				{
					id: "inv-revoked",
					email: "rev@acme.com",
					type: "ORG_MEMBER",
					status: "REVOKED",
					role: "USER",
					orgId: "org-1",
					invitedById: "sa-1",
					tokenHash: hashInviteToken("revoked-token"),
					expiresAt: new Date(Date.now() + 86_400_000),
					acceptedAt: null,
					revokedAt: new Date(),
					createdAt: new Date(),
				},
				{
					id: "inv-used",
					email: "used@acme.com",
					type: "ORG_MEMBER",
					status: "ACCEPTED",
					role: "USER",
					orgId: "org-1",
					invitedById: "sa-1",
					tokenHash: hashInviteToken("used-token"),
					expiresAt: new Date(Date.now() + 86_400_000),
					acceptedAt: new Date(),
					revokedAt: null,
					createdAt: new Date(),
				},
			],
		});

		const details = await lookupInvitationByToken(db, "valid-token");
		expect(details).toEqual({
			email: "new@acme.com",
			inviterName: "Sarah Owner",
			organizationName: "Acme Corp",
			role: "ADMIN",
		});

		for (const bad of [
			"unknown-token",
			"expired-token",
			"revoked-token",
			"used-token",
		]) {
			await expect(lookupInvitationByToken(db, bad)).rejects.toMatchObject({
				status: 400,
				message: "Invalid or expired invitation",
			});
		}
	});

	it("enforces role caps on invite (ADMIN/INDIVIDUAL cannot invite SUPER_ADMIN; USER cannot invite)", async () => {
		const { db } = makeInvitationsDb({
			users: [
				{ id: "admin-1", email: "admin@acme.com", name: "Admin" },
				{ id: "user-1", email: "user@acme.com", name: "User" },
				{ id: "ind-1", email: "ind@solo.com", name: "Solo" },
			],
			profiles: [
				{ userId: "admin-1", accountType: "ORGANIZATION", orgId: "org-1" },
				{ userId: "user-1", accountType: "ORGANIZATION", orgId: "org-1" },
				{ userId: "ind-1", accountType: "INDIVIDUAL", orgId: null },
			],
			members: [
				{ userId: "admin-1", orgId: "org-1", role: "ADMIN" },
				{ userId: "user-1", orgId: "org-1", role: "USER" },
			],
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
			],
			workspaceMembers: [
				{ workspaceId: "ws-org", userId: "admin-1", role: null },
				{ workspaceId: "ws-org", userId: "user-1", role: null },
				{ workspaceId: "ws-ind", userId: "ind-1", role: "SUPER_ADMIN" },
			],
		});
		const sendEmail = vi.fn().mockResolvedValue(undefined);

		await expect(
			createWorkspaceInvitation(
				{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
				{
					userId: "admin-1",
					workspaceId: "ws-org",
					input: { email: "t1@acme.com", role: "SUPER_ADMIN" },
				},
			),
		).rejects.toMatchObject({ status: 403 });

		await expect(
			createWorkspaceInvitation(
				{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
				{
					userId: "user-1",
					workspaceId: "ws-org",
					input: { email: "t2@acme.com", role: "USER" },
				},
			),
		).rejects.toMatchObject({ status: 403 });

		await expect(
			createWorkspaceInvitation(
				{ db, mailer: { sendWorkspaceInvitationEmail: sendEmail } },
				{
					userId: "ind-1",
					workspaceId: "ws-ind",
					input: { email: "t3@solo.com", role: "SUPER_ADMIN" },
				},
			),
		).rejects.toMatchObject({ status: 403 });
	});
});

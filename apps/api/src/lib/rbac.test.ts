import type { Role } from "@workspace/shared";
import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../generated/prisma/client";
import { getAccessibleWorkspace } from "./actor";
import { AppError } from "./app-error";
import {
	type Action,
	type Actor,
	assertCan,
	can,
	invitableRoles,
	type Target,
	visibleProfilesWhere,
	visibleWorkspacesWhere,
} from "./policy";
import { generateUuidV7 } from "./uuid";

function makeActor(overrides: Partial<Actor> = {}): Actor {
	const userId = overrides.userId ?? "user-1";
	return {
		userId,
		role: "SUPER_ADMIN",
		accountType: "ORGANIZATION",
		orgId: "org-1",
		...overrides,
	};
}

describe("generateUuidV7", () => {
	it("generates valid RFC 9562 UUIDv7 strings", () => {
		const id = generateUuidV7();
		expect(id).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
		);
	});

	it("generates unique, time-ordered IDs across ticks", async () => {
		const first = generateUuidV7();
		await new Promise((resolve) => setTimeout(resolve, 2));
		const second = generateUuidV7();
		expect(first < second).toBe(true);
	});
});

describe("RBAC permission matrix (can / assertCan)", () => {
	interface MatrixCase {
		label: string;
		actor: Partial<Actor>;
		action: Action;
		target?: Target;
		expected: boolean;
	}

	const cases: MatrixCase[] = [
		// workspace:create
		{
			label: "ORG SUPER_ADMIN can create workspace",
			actor: { role: "SUPER_ADMIN", accountType: "ORGANIZATION" },
			action: "workspace:create",
			expected: true,
		},
		{
			label: "ORG ADMIN can create workspace",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "workspace:create",
			expected: true,
		},
		{
			label: "ORG USER cannot create workspace",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "workspace:create",
			expected: false,
		},
		{
			label: "INDIVIDUAL cannot create workspace even with SUPER_ADMIN role",
			actor: { role: "SUPER_ADMIN", accountType: "INDIVIDUAL" },
			action: "workspace:create",
			expected: false,
		},

		// workspace:edit
		{
			label: "ORG SUPER_ADMIN can edit any org workspace",
			actor: { role: "SUPER_ADMIN", accountType: "ORGANIZATION" },
			action: "workspace:edit",
			target: { workspaceOwnerId: "other-user" },
			expected: true,
		},
		{
			label: "ORG ADMIN can edit any org workspace",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "workspace:edit",
			target: { workspaceOwnerId: "other-user" },
			expected: true,
		},
		{
			label: "ORG USER can edit own workspace",
			actor: { userId: "u1", role: "USER", accountType: "ORGANIZATION" },
			action: "workspace:edit",
			target: { workspaceOwnerId: "u1" },
			expected: true,
		},
		{
			label: "ORG USER cannot edit someone else's workspace",
			actor: { userId: "u1", role: "USER", accountType: "ORGANIZATION" },
			action: "workspace:edit",
			target: { workspaceOwnerId: "u2" },
			expected: false,
		},
		{
			label: "INDIVIDUAL can edit own personal workspace",
			actor: {
				userId: "ind-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
			},
			action: "workspace:edit",
			target: { workspaceOwnerId: "ind-1", workspaceIsPersonal: true },
			expected: true,
		},
		{
			label: "INDIVIDUAL cannot edit another user's workspace",
			actor: {
				userId: "ind-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
			},
			action: "workspace:edit",
			target: { workspaceOwnerId: "other-user" },
			expected: false,
		},

		// workspace:delete
		{
			label: "ORG SUPER_ADMIN can delete non-personal workspace",
			actor: { role: "SUPER_ADMIN", accountType: "ORGANIZATION" },
			action: "workspace:delete",
			target: { workspaceIsPersonal: false },
			expected: true,
		},
		{
			label: "ORG ADMIN can delete non-personal workspace",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "workspace:delete",
			target: { workspaceIsPersonal: false },
			expected: true,
		},
		{
			label: "ORG SUPER_ADMIN cannot delete personal workspace",
			actor: { role: "SUPER_ADMIN", accountType: "ORGANIZATION" },
			action: "workspace:delete",
			target: { workspaceIsPersonal: true },
			expected: false,
		},
		{
			label: "ORG USER cannot delete workspace",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "workspace:delete",
			target: { workspaceIsPersonal: false },
			expected: false,
		},
		{
			label: "INDIVIDUAL cannot delete workspace",
			actor: { role: "SUPER_ADMIN", accountType: "INDIVIDUAL" },
			action: "workspace:delete",
			target: { workspaceIsPersonal: false },
			expected: false,
		},

		// member:invite
		{
			label: "ORG SUPER_ADMIN can invite SUPER_ADMIN",
			actor: { role: "SUPER_ADMIN", accountType: "ORGANIZATION" },
			action: "member:invite",
			target: { newRole: "SUPER_ADMIN" },
			expected: true,
		},
		{
			label: "ORG ADMIN can invite ADMIN and USER",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "member:invite",
			target: { newRole: "ADMIN" },
			expected: true,
		},
		{
			label: "ORG ADMIN cannot invite SUPER_ADMIN",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "member:invite",
			target: { newRole: "SUPER_ADMIN" },
			expected: false,
		},
		{
			label: "ORG USER cannot invite",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "member:invite",
			target: { newRole: "USER" },
			expected: false,
		},

		// member:remove
		{
			label: "ORG ADMIN can remove USER",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "member:remove",
			target: { memberId: "u2", memberRole: "USER", orgSuperAdminCount: 1 },
			expected: true,
		},
		{
			label: "ORG ADMIN cannot remove SUPER_ADMIN",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "member:remove",
			target: {
				memberId: "sa1",
				memberRole: "SUPER_ADMIN",
				orgSuperAdminCount: 2,
			},
			expected: false,
		},
		{
			label: "ORG SUPER_ADMIN cannot remove last SUPER_ADMIN",
			actor: {
				userId: "sa1",
				role: "SUPER_ADMIN",
				accountType: "ORGANIZATION",
			},
			action: "member:remove",
			target: {
				memberId: "sa1",
				memberRole: "SUPER_ADMIN",
				orgSuperAdminCount: 1,
			},
			expected: false,
		},
		{
			label: "ORG SUPER_ADMIN can remove another SUPER_ADMIN when >= 2 exist",
			actor: {
				userId: "sa1",
				role: "SUPER_ADMIN",
				accountType: "ORGANIZATION",
			},
			action: "member:remove",
			target: {
				memberId: "sa2",
				memberRole: "SUPER_ADMIN",
				orgSuperAdminCount: 2,
			},
			expected: true,
		},

		// member:change-role
		{
			label: "ORG SUPER_ADMIN cannot change own role",
			actor: {
				userId: "sa1",
				role: "SUPER_ADMIN",
				accountType: "ORGANIZATION",
			},
			action: "member:change-role",
			target: {
				memberId: "sa1",
				memberRole: "SUPER_ADMIN",
				newRole: "ADMIN",
				orgSuperAdminCount: 2,
			},
			expected: false,
		},
		{
			label: "ORG SUPER_ADMIN cannot demote last SUPER_ADMIN",
			actor: {
				userId: "sa1",
				role: "SUPER_ADMIN",
				accountType: "ORGANIZATION",
			},
			action: "member:change-role",
			target: {
				memberId: "sa2",
				memberRole: "SUPER_ADMIN",
				newRole: "ADMIN",
				orgSuperAdminCount: 1,
			},
			expected: false,
		},
		{
			label: "ORG SUPER_ADMIN can demote SUPER_ADMIN when >= 2 exist",
			actor: {
				userId: "sa1",
				role: "SUPER_ADMIN",
				accountType: "ORGANIZATION",
			},
			action: "member:change-role",
			target: {
				memberId: "sa2",
				memberRole: "SUPER_ADMIN",
				newRole: "ADMIN",
				orgSuperAdminCount: 2,
			},
			expected: true,
		},
		{
			label: "ORG ADMIN cannot change member role",
			actor: { userId: "a1", role: "ADMIN", accountType: "ORGANIZATION" },
			action: "member:change-role",
			target: { memberId: "u1", memberRole: "USER", newRole: "ADMIN" },
			expected: false,
		},
		{
			label: "INDIVIDUAL owner can change invitee role to ADMIN or USER",
			actor: {
				userId: "ind-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
			},
			action: "member:change-role",
			target: { memberId: "u1", memberRole: "USER", newRole: "ADMIN" },
			expected: true,
		},
		{
			label: "INDIVIDUAL owner cannot promote invitee to SUPER_ADMIN",
			actor: {
				userId: "ind-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
			},
			action: "member:change-role",
			target: { memberId: "u1", memberRole: "ADMIN", newRole: "SUPER_ADMIN" },
			expected: false,
		},
		{
			label: "ORG SUPER_ADMIN cannot remove self",
			actor: {
				userId: "sa1",
				role: "SUPER_ADMIN",
				accountType: "ORGANIZATION",
			},
			action: "member:remove",
			target: {
				memberId: "sa1",
				memberRole: "SUPER_ADMIN",
				orgSuperAdminCount: 2,
			},
			expected: false,
		},
		{
			label: "ORG SUPER_ADMIN can list members",
			actor: { role: "SUPER_ADMIN", accountType: "ORGANIZATION" },
			action: "member:list",
			expected: true,
		},
		{
			label: "ORG ADMIN can list members",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "member:list",
			expected: true,
		},
		{
			label: "ORG USER cannot list members",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "member:list",
			expected: false,
		},
		{
			label: "ORG SUPER_ADMIN can manage any invitation",
			actor: {
				userId: "sa1",
				role: "SUPER_ADMIN",
				accountType: "ORGANIZATION",
			},
			action: "invitation:manage",
			target: { invitedById: "other-admin" },
			expected: true,
		},
		{
			label: "ORG ADMIN can manage own invitation",
			actor: { userId: "a1", role: "ADMIN", accountType: "ORGANIZATION" },
			action: "invitation:manage",
			target: { invitedById: "a1" },
			expected: true,
		},
		{
			label: "ORG ADMIN cannot manage another user's invitation",
			actor: { userId: "a1", role: "ADMIN", accountType: "ORGANIZATION" },
			action: "invitation:manage",
			target: { invitedById: "a2" },
			expected: false,
		},
		{
			label: "ORG ADMIN can manage workspaces for USER",
			actor: { userId: "a1", role: "ADMIN", accountType: "ORGANIZATION" },
			action: "member:manage-workspaces",
			target: { memberId: "u1", memberRole: "USER" },
			expected: true,
		},
		{
			label: "ORG ADMIN cannot manage workspaces for SUPER_ADMIN",
			actor: { userId: "a1", role: "ADMIN", accountType: "ORGANIZATION" },
			action: "member:manage-workspaces",
			target: { memberId: "sa1", memberRole: "SUPER_ADMIN" },
			expected: false,
		},
		{
			label: "INDIVIDUAL owner can invite ADMIN to own workspace",
			actor: {
				userId: "ind-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "member:invite",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				newRole: "ADMIN",
			},
			expected: true,
		},
		{
			label: "INDIVIDUAL guest cannot invite even as ADMIN",
			actor: {
				userId: "guest-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "member:invite",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				resolvedRole: "ADMIN",
				newRole: "USER",
			},
			expected: false,
		},
		{
			label: "INDIVIDUAL guest cannot remove members even as ADMIN",
			actor: {
				userId: "guest-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "member:remove",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				resolvedRole: "ADMIN",
				memberId: "u2",
				memberRole: "USER",
			},
			expected: false,
		},
		{
			label: "INDIVIDUAL guest cannot rename owner workspace even as ADMIN",
			actor: {
				userId: "guest-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "workspace:edit",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				resolvedRole: "ADMIN",
			},
			expected: false,
		},
		{
			label: "INDIVIDUAL owner can remove member from own workspace",
			actor: {
				userId: "ind-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "member:remove",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				memberId: "guest-1",
				memberRole: "ADMIN",
			},
			expected: true,
		},
		// catalog:read & catalog:write
		{
			label: "ORG SUPER_ADMIN can read catalog",
			actor: { role: "SUPER_ADMIN", accountType: "ORGANIZATION" },
			action: "catalog:read",
			expected: true,
		},
		{
			label: "ORG SUPER_ADMIN can write catalog",
			actor: { role: "SUPER_ADMIN", accountType: "ORGANIZATION" },
			action: "catalog:write",
			expected: true,
		},
		{
			label: "ORG ADMIN can read catalog",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "catalog:read",
			expected: true,
		},
		{
			label: "ORG ADMIN can write catalog",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "catalog:write",
			expected: true,
		},
		{
			label: "ORG USER can read catalog",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "catalog:read",
			expected: true,
		},
		{
			label: "ORG USER can write catalog",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "catalog:write",
			expected: true,
		},
		{
			label: "INDIVIDUAL owner can read catalog",
			actor: {
				userId: "ind-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "catalog:read",
			expected: true,
		},
		{
			label: "INDIVIDUAL owner can write catalog",
			actor: {
				userId: "ind-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "catalog:write",
			expected: true,
		},
		{
			label: "Workspace guest USER can read catalog",
			actor: {
				userId: "guest-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "catalog:read",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				resolvedRole: "USER",
			},
			expected: true,
		},
		{
			label: "Workspace guest USER can write catalog",
			actor: {
				userId: "guest-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "catalog:write",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				resolvedRole: "USER",
			},
			expected: true,
		},
		{
			label: "Workspace guest ADMIN can write catalog",
			actor: {
				userId: "guest-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "catalog:write",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				resolvedRole: "ADMIN",
			},
			expected: true,
		},
		{
			label: "Unresolved workspace role cannot read catalog",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "catalog:read",
			target: { resolvedRole: null },
			expected: false,
		},
		{
			label: "Unresolved workspace role cannot write catalog",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "catalog:write",
			target: { resolvedRole: null },
			expected: false,
		},
		// report:read & report:write
		{
			label: "ORG SUPER_ADMIN can read reports",
			actor: { role: "SUPER_ADMIN", accountType: "ORGANIZATION" },
			action: "report:read",
			expected: true,
		},
		{
			label: "ORG SUPER_ADMIN can write reports",
			actor: { role: "SUPER_ADMIN", accountType: "ORGANIZATION" },
			action: "report:write",
			expected: true,
		},
		{
			label: "ORG ADMIN can read reports",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "report:read",
			expected: true,
		},
		{
			label: "ORG ADMIN can write reports",
			actor: { role: "ADMIN", accountType: "ORGANIZATION" },
			action: "report:write",
			expected: true,
		},
		{
			label: "ORG USER can read reports",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "report:read",
			expected: true,
		},
		{
			label: "ORG USER can write reports",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "report:write",
			expected: true,
		},
		{
			label: "INDIVIDUAL owner can read reports",
			actor: {
				userId: "ind-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "report:read",
			expected: true,
		},
		{
			label: "INDIVIDUAL owner can write reports",
			actor: {
				userId: "ind-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "report:write",
			expected: true,
		},
		{
			label: "Workspace guest USER can read reports",
			actor: {
				userId: "guest-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "report:read",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				resolvedRole: "USER",
			},
			expected: true,
		},
		{
			label: "Workspace guest USER can write reports",
			actor: {
				userId: "guest-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "report:write",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				resolvedRole: "USER",
			},
			expected: true,
		},
		{
			label: "Workspace guest ADMIN can write reports",
			actor: {
				userId: "guest-1",
				role: "SUPER_ADMIN",
				accountType: "INDIVIDUAL",
				orgId: null,
			},
			action: "report:write",
			target: {
				workspaceOrgId: null,
				workspaceOwnerId: "ind-1",
				resolvedRole: "ADMIN",
			},
			expected: true,
		},
		{
			label: "Unresolved workspace role cannot read reports",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "report:read",
			target: { resolvedRole: null },
			expected: false,
		},
		{
			label: "Unresolved workspace role cannot write reports",
			actor: { role: "USER", accountType: "ORGANIZATION" },
			action: "report:write",
			target: { resolvedRole: null },
			expected: false,
		},
	];

	it.each(cases)("$label", ({ actor, action, target, expected }) => {
		const fullActor = makeActor(actor);
		expect(can(fullActor, action, target)).toBe(expected);
		if (expected) {
			expect(() => assertCan(fullActor, action, target)).not.toThrow();
		} else {
			expect(() => assertCan(fullActor, action, target)).toThrow(AppError);
		}
	});
});

describe("invitableRoles", () => {
	it.each<{ actor: Partial<Actor>; expected: Role[] }>([
		{
			actor: { accountType: "INDIVIDUAL", role: "SUPER_ADMIN" },
			expected: ["ADMIN", "USER"],
		},
		{
			actor: { accountType: "ORGANIZATION", role: "SUPER_ADMIN" },
			expected: ["SUPER_ADMIN", "ADMIN", "USER"],
		},
		{
			actor: { accountType: "ORGANIZATION", role: "ADMIN" },
			expected: ["ADMIN", "USER"],
		},
		{
			actor: { accountType: "ORGANIZATION", role: "USER" },
			expected: [],
		},
	])(
		"returns $expected for $actor.accountType / $actor.role",
		({ actor, expected }) => {
			expect(invitableRoles(makeActor(actor))).toEqual(expected);
		},
	);
});

describe("visibility filters", () => {
	it("computes visibleWorkspacesWhere by role and orgId null", () => {
		expect(
			visibleWorkspacesWhere(
				makeActor({ role: "SUPER_ADMIN", orgId: "org-1" }),
			),
		).toEqual({
			deletedAt: null,
			orgId: "org-1",
		});

		expect(
			visibleWorkspacesWhere(
				makeActor({
					userId: "admin-a",
					role: "ADMIN",
					orgId: "org-1",
				}),
			),
		).toEqual({
			deletedAt: null,
			orgId: "org-1",
			OR: [
				{ members: { some: { userId: "admin-a" } } },
				{
					isPersonal: true,
					createdBy: {
						lineageAncestors: {
							some: { ancestorId: "admin-a" },
						},
					},
				},
			],
		});

		expect(
			visibleWorkspacesWhere(
				makeActor({ userId: "u-1", role: "USER", orgId: "org-1" }),
			),
		).toEqual({
			deletedAt: null,
			orgId: "org-1",
			members: { some: { userId: "u-1" } },
		});

		expect(
			visibleWorkspacesWhere(
				makeActor({
					userId: "ind-1",
					accountType: "INDIVIDUAL",
					orgId: null,
				}),
			),
		).toEqual({
			deletedAt: null,
			members: { some: { userId: "ind-1" } },
		});
	});

	it("computes visibleProfilesWhere by role and InviteLineage", () => {
		expect(
			visibleProfilesWhere(makeActor({ role: "SUPER_ADMIN", orgId: "org-1" })),
		).toEqual({
			orgId: "org-1",
		});
		expect(
			visibleProfilesWhere(
				makeActor({ userId: "admin-a", role: "ADMIN", orgId: "org-1" }),
			),
		).toEqual({
			orgId: "org-1",
			OR: [
				{ userId: "admin-a" },
				{
					user: {
						lineageAncestors: {
							some: { ancestorId: "admin-a" },
						},
					},
				},
			],
		});
		expect(
			visibleProfilesWhere(
				makeActor({
					userId: "ind-1",
					role: "SUPER_ADMIN",
					accountType: "INDIVIDUAL",
					orgId: null,
				}),
			),
		).toEqual({
			userId: "ind-1",
		});
		expect(
			visibleProfilesWhere(makeActor({ userId: "u-1", role: "USER" })),
		).toEqual({
			userId: "u-1",
		});
	});
});

describe("getAccessibleWorkspace", () => {
	it("returns workspace when visibleWorkspacesWhere matches", async () => {
		const actor = makeActor({ userId: "u-1", role: "USER", orgId: "org-1" });
		const workspace = { id: "ws-1", name: "Main", deletedAt: null };
		const findFirst = vi.fn().mockResolvedValue(workspace);
		const db = { workspace: { findFirst } } as unknown as PrismaClient;

		const result = await getAccessibleWorkspace(db, actor, "ws-1");

		expect(result).toBe(workspace);
		expect(findFirst).toHaveBeenCalledWith({
			where: {
				AND: [{ id: "ws-1" }, visibleWorkspacesWhere(actor)],
			},
		});
	});

	it("throws AppError(404) when workspace is hidden or deleted", async () => {
		const actor = makeActor({ userId: "u-1", role: "USER", orgId: "org-1" });
		const findFirst = vi.fn().mockResolvedValue(null);
		const db = { workspace: { findFirst } } as unknown as PrismaClient;

		await expect(
			getAccessibleWorkspace(db, actor, "ws-hidden"),
		).rejects.toThrow(AppError);
		await expect(
			getAccessibleWorkspace(db, actor, "ws-hidden"),
		).rejects.toMatchObject({ status: 404 });
	});
});

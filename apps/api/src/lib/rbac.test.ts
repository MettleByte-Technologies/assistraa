import { describe, expect, it } from "vitest";
import {
	buildChildInvitePath,
	buildRootInvitePath,
	can,
	canInviteRole,
	getVisibleProfileFilter,
} from "./policy";
import { generateUuidV7 } from "./uuid";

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

describe("invite-path & RBAC helpers", () => {
	it("builds root and child invite paths", () => {
		const root = buildRootInvitePath("user-a");
		expect(root).toBe("/user-a/");
		const childB = buildChildInvitePath(root, "user-b");
		expect(childB).toBe("/user-a/user-b/");
		const childC = buildChildInvitePath(childB, "user-c");
		expect(childC).toBe("/user-a/user-b/user-c/");
	});

	it("computes visibility filters by role", () => {
		expect(getVisibleProfileFilter("SUPER_ADMIN", "a", "/a/")).toEqual({});
		expect(getVisibleProfileFilter("ADMIN", "b", "/a/b/")).toEqual({
			invitePath: { startsWith: "/a/b/" },
		});
		expect(getVisibleProfileFilter("USER", "c", "/a/b/c/")).toEqual({
			userId: "c",
		});
	});

	it("enforces invitation role hierarchy", () => {
		expect(canInviteRole("SUPER_ADMIN", "ADMIN")).toBe(true);
		expect(canInviteRole("SUPER_ADMIN", "USER")).toBe(true);
		expect(canInviteRole("SUPER_ADMIN", "SUPER_ADMIN")).toBe(false);
		expect(canInviteRole("ADMIN", "USER")).toBe(true);
		expect(canInviteRole("ADMIN", "ADMIN")).toBe(false);
		expect(canInviteRole("USER", "USER")).toBe(false);
	});
});

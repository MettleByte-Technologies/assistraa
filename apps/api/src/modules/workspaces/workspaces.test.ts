import { describe, expect, it } from "vitest";
import type { PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	createWorkspace,
	createWorkspaceInvitation,
} from "./workspaces.service";

function makeStubDb(overrides: Partial<Record<string, unknown>> = {}) {
	return {
		profile: {
			findUnique: async () => null,
		},
		workspace: {
			findUnique: async () => null,
		},
		workspaceMember: {
			findFirst: async () => null,
		},
		...overrides,
	} as unknown as PrismaClient;
}

describe("workspaces.service", () => {
	it("rejects workspace creation for INDIVIDUAL accounts", async () => {
		const db = makeStubDb({
			profile: {
				findUnique: async () => ({
					userId: "user-1",
					accountType: "INDIVIDUAL",
					orgId: null,
				}),
			},
		});

		await expect(
			createWorkspace(db, {
				userId: "user-1",
				authSessionId: "sess-1",
				input: { name: "Second Workspace" },
			}),
		).rejects.toThrow(AppError);
	});

	it("rejects invitations to a personal workspace", async () => {
		const db = makeStubDb({
			workspace: {
				findUnique: async () => ({
					id: "ws-personal",
					orgId: "org-1",
					isPersonal: true,
				}),
			},
		});

		await expect(
			createWorkspaceInvitation(db, {
				userId: "user-1",
				workspaceContext: {
					workspaceId: "ws-personal",
					role: "SUPER_ADMIN",
					invitePath: "/user-1/",
				},
				input: { email: "invitee@example.com", role: "USER" },
			}),
		).rejects.toThrow("Cannot invite members to a personal workspace");
	});
});

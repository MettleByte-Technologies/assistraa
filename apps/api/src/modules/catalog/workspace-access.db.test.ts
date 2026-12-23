import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "../../lib/app-error";
import { measureDbQueries } from "../../lib/db-metrics";
import { prisma } from "../../lib/prisma";
import { generateUuidV7 } from "../../lib/uuid";
import { getReportCostsSummary } from "../reports/reports.costs";
import {
	createReport,
	getReport,
	listReports,
} from "../reports/reports.service";
import {
	resolveWorkspaceCatalogAccess,
	resolveWorkspaceCatalogAccessLegacy,
	type WorkspaceAccessAction,
} from "./catalog-lookup";

type Outcome =
	| { ok: true; workspaceId: string; workspaceName: string }
	| { ok: false; status: number; message: string };

async function captureOutcome(
	fn: () => Promise<{ id: string; name: string }>,
): Promise<Outcome> {
	try {
		const ws = await fn();
		return { ok: true, workspaceId: ws.id, workspaceName: ws.name };
	} catch (err) {
		if (err instanceof AppError) {
			return { ok: false, status: err.status, message: err.message };
		}
		throw err;
	}
}

describe("one-query workspace access path (differential & query-budget)", () => {
	let orgAId: string;
	let orgBId: string;
	let superAdminId: string;
	let adminParentId: string;
	let adminChildId: string;
	let adminUnrelatedId: string;
	let userMemberId: string;
	let guestUserId: string;
	let individualOwnerId: string;
	let unboardedUserId: string;
	let missingMemberOrgUserId: string;

	let wsOrgSharedId: string;
	let wsOrgRestrictedId: string;
	let wsChildPersonalId: string;
	let wsUnrelatedPersonalId: string;
	let wsSoftDeletedId: string;
	let wsWrongOrgId: string;
	let wsIndividualOwnerId: string;
	let sampleReportId: string;

	beforeAll(async () => {
		orgAId = generateUuidV7();
		orgBId = generateUuidV7();
		superAdminId = generateUuidV7();
		adminParentId = generateUuidV7();
		adminChildId = generateUuidV7();
		adminUnrelatedId = generateUuidV7();
		userMemberId = generateUuidV7();
		guestUserId = generateUuidV7();
		individualOwnerId = generateUuidV7();
		unboardedUserId = generateUuidV7();
		missingMemberOrgUserId = generateUuidV7();

		wsOrgSharedId = generateUuidV7();
		wsOrgRestrictedId = generateUuidV7();
		wsChildPersonalId = generateUuidV7();
		wsUnrelatedPersonalId = generateUuidV7();
		wsSoftDeletedId = generateUuidV7();
		wsWrongOrgId = generateUuidV7();
		wsIndividualOwnerId = generateUuidV7();

		const allUsers = [
			superAdminId,
			adminParentId,
			adminChildId,
			adminUnrelatedId,
			userMemberId,
			guestUserId,
			individualOwnerId,
			unboardedUserId,
			missingMemberOrgUserId,
		];

		await prisma.user.createMany({
			data: allUsers.map((id, idx) => ({
				id,
				name: `Access User ${idx}`,
				email: `access-${id}@test.local`,
				emailVerified: true,
			})),
		});

		await prisma.organization.createMany({
			data: [
				{ id: orgAId, name: "Org A", ownerId: superAdminId },
				{ id: orgBId, name: "Org B", ownerId: adminUnrelatedId },
			],
		});

		await prisma.profile.createMany({
			data: [
				{
					userId: superAdminId,
					accountType: "ORGANIZATION",
					orgId: orgAId,
					firstName: "Super",
					lastName: "Admin",
					jobRole: "founder",
					industry: "ecommerce",
				},
				{
					userId: adminParentId,
					accountType: "ORGANIZATION",
					orgId: orgAId,
					firstName: "Admin",
					lastName: "Parent",
					jobRole: "ops",
					industry: "ecommerce",
				},
				{
					userId: adminChildId,
					accountType: "ORGANIZATION",
					orgId: orgAId,
					firstName: "Admin",
					lastName: "Child",
					jobRole: "ops",
					industry: "ecommerce",
				},
				{
					userId: adminUnrelatedId,
					accountType: "ORGANIZATION",
					orgId: orgAId,
					firstName: "Admin",
					lastName: "Unrelated",
					jobRole: "ops",
					industry: "ecommerce",
				},
				{
					userId: userMemberId,
					accountType: "ORGANIZATION",
					orgId: orgAId,
					firstName: "Org",
					lastName: "User",
					jobRole: "analyst",
					industry: "ecommerce",
				},
				{
					userId: guestUserId,
					accountType: "INDIVIDUAL",
					orgId: null,
					firstName: "Guest",
					lastName: "User",
					jobRole: "analyst",
					industry: "ecommerce",
				},
				{
					userId: individualOwnerId,
					accountType: "INDIVIDUAL",
					orgId: null,
					firstName: "Ind",
					lastName: "Owner",
					jobRole: "founder",
					industry: "ecommerce",
				},
				{
					userId: missingMemberOrgUserId,
					accountType: "ORGANIZATION",
					orgId: orgAId,
					firstName: "No",
					lastName: "Member",
					jobRole: "ops",
					industry: "ecommerce",
				},
			],
		});

		await prisma.member.createMany({
			data: [
				{ userId: superAdminId, orgId: orgAId, role: "SUPER_ADMIN" },
				{ userId: adminParentId, orgId: orgAId, role: "ADMIN" },
				{ userId: adminChildId, orgId: orgAId, role: "USER" },
				{ userId: adminUnrelatedId, orgId: orgAId, role: "ADMIN" },
				{ userId: userMemberId, orgId: orgAId, role: "USER" },
			],
		});

		await prisma.inviteLineage.create({
			data: { ancestorId: adminParentId, descendantId: adminChildId },
		});

		await prisma.workspace.createMany({
			data: [
				{
					id: wsOrgSharedId,
					name: "Org Shared",
					orgId: orgAId,
					createdById: superAdminId,
					isPersonal: false,
				},
				{
					id: wsOrgRestrictedId,
					name: "Org Restricted",
					orgId: orgAId,
					createdById: superAdminId,
					isPersonal: false,
				},
				{
					id: wsChildPersonalId,
					name: "Child Personal",
					orgId: orgAId,
					createdById: adminChildId,
					isPersonal: true,
				},
				{
					id: wsUnrelatedPersonalId,
					name: "Unrelated Personal",
					orgId: orgAId,
					createdById: adminUnrelatedId,
					isPersonal: true,
				},
				{
					id: wsSoftDeletedId,
					name: "Deleted WS",
					orgId: orgAId,
					createdById: superAdminId,
					isPersonal: false,
					deletedAt: new Date(),
				},
				{
					id: wsWrongOrgId,
					name: "Org B WS",
					orgId: orgBId,
					createdById: adminUnrelatedId,
					isPersonal: false,
				},
				{
					id: wsIndividualOwnerId,
					name: "Individual Owner WS",
					orgId: null,
					createdById: individualOwnerId,
					isPersonal: true,
				},
			],
		});

		await prisma.workspaceMember.createMany({
			data: [
				{ workspaceId: wsOrgSharedId, userId: adminParentId, role: null },
				{ workspaceId: wsOrgSharedId, userId: userMemberId, role: null },
				{ workspaceId: wsChildPersonalId, userId: adminChildId, role: null },
				{
					workspaceId: wsUnrelatedPersonalId,
					userId: adminUnrelatedId,
					role: null,
				},
				{ workspaceId: wsSoftDeletedId, userId: superAdminId, role: null },
				{ workspaceId: wsSoftDeletedId, userId: userMemberId, role: null },
				{
					workspaceId: wsIndividualOwnerId,
					userId: individualOwnerId,
					role: null,
				},
				{
					workspaceId: wsIndividualOwnerId,
					userId: guestUserId,
					role: "USER",
				},
			],
		});

		const report = await createReport(prisma, {
			userId: superAdminId,
			workspaceId: wsOrgSharedId,
			input: {
				name: "Access Budget Report",
				salesChannel: "AMAZON",
				dateFrom: "2026-01-01",
				dateTo: "2026-01-31",
			},
		});
		sampleReportId = report.id;
	});

	afterAll(async () => {
		await prisma.workspace.deleteMany({
			where: {
				id: {
					in: [
						wsOrgSharedId,
						wsOrgRestrictedId,
						wsChildPersonalId,
						wsUnrelatedPersonalId,
						wsSoftDeletedId,
						wsWrongOrgId,
						wsIndividualOwnerId,
					],
				},
			},
		});
		await prisma.organization.deleteMany({
			where: { id: { in: [orgAId, orgBId] } },
		});
		await prisma.user.deleteMany({
			where: {
				id: {
					in: [
						superAdminId,
						adminParentId,
						adminChildId,
						adminUnrelatedId,
						userMemberId,
						guestUserId,
						individualOwnerId,
						unboardedUserId,
						missingMemberOrgUserId,
					],
				},
			},
		});
	});

	it("differential: one-query path matches legacy 3-query path identically across all actors and workspaces", async () => {
		const actors = [
			superAdminId,
			adminParentId,
			adminChildId,
			adminUnrelatedId,
			userMemberId,
			guestUserId,
			individualOwnerId,
			unboardedUserId,
			missingMemberOrgUserId,
		];
		const workspaces = [
			wsOrgSharedId,
			wsOrgRestrictedId,
			wsChildPersonalId,
			wsUnrelatedPersonalId,
			wsSoftDeletedId,
			wsWrongOrgId,
			wsIndividualOwnerId,
			generateUuidV7(), // non-existent workspace
		];
		const actions: WorkspaceAccessAction[] = ["report:read", "report:write"];

		for (const actorId of actors) {
			for (const workspaceId of workspaces) {
				for (const action of actions) {
					const legacy = await captureOutcome(() =>
						resolveWorkspaceCatalogAccessLegacy(
							prisma,
							actorId,
							workspaceId,
							action,
						),
					);
					const single = await captureOutcome(() =>
						resolveWorkspaceCatalogAccess(prisma, actorId, workspaceId, action),
					);
					expect(
						single,
						`actor=${actorId} ws=${workspaceId} action=${action}`,
					).toEqual(legacy);
				}
			}
		}

		// Explicitly verify key positive/negative expectations
		await expect(
			resolveWorkspaceCatalogAccess(
				prisma,
				adminParentId,
				wsChildPersonalId,
				"report:write",
			),
		).resolves.toMatchObject({ id: wsChildPersonalId });

		await expect(
			resolveWorkspaceCatalogAccess(
				prisma,
				adminParentId,
				wsUnrelatedPersonalId,
				"report:read",
			),
		).rejects.toThrow("Workspace not found");

		await expect(
			resolveWorkspaceCatalogAccess(
				prisma,
				guestUserId,
				wsIndividualOwnerId,
				"report:write",
			),
		).resolves.toMatchObject({ id: wsIndividualOwnerId });

		await expect(
			resolveWorkspaceCatalogAccess(
				prisma,
				superAdminId,
				wsSoftDeletedId,
				"report:read",
			),
		).rejects.toThrow("Workspace not found");

		await expect(
			resolveWorkspaceCatalogAccess(
				prisma,
				superAdminId,
				wsWrongOrgId,
				"report:read",
			),
		).rejects.toThrow("Workspace not found");
	});

	it("query budget: one-query access path executes 1 DB query and authenticated reads execute <= 3 DB queries", async () => {
		const accessRun = await measureDbQueries(() =>
			resolveWorkspaceCatalogAccess(
				prisma,
				adminParentId,
				wsChildPersonalId,
				"report:read",
			),
		);
		expect(accessRun.result.id).toBe(wsChildPersonalId);
		expect(accessRun.dbQueries).toBe(1);

		const getReportRun = await measureDbQueries(() =>
			getReport(prisma, {
				userId: superAdminId,
				workspaceId: wsOrgSharedId,
				reportId: sampleReportId,
			}),
		);
		expect(getReportRun.result.id).toBe(sampleReportId);
		expect(getReportRun.dbQueries).toBeLessThanOrEqual(3);

		const listReportsRun = await measureDbQueries(() =>
			listReports(prisma, {
				userId: superAdminId,
				workspaceId: wsOrgSharedId,
				query: { page: 1, pageSize: 25, sortBy: "createdAt", sortDir: "desc" },
			}),
		);
		expect(listReportsRun.result.items.length).toBeGreaterThanOrEqual(1);
		expect(listReportsRun.dbQueries).toBeLessThanOrEqual(3);

		const costsSummaryRun = await measureDbQueries(() =>
			getReportCostsSummary(prisma, {
				userId: superAdminId,
				workspaceId: wsOrgSharedId,
				reportId: sampleReportId,
			}),
		);
		expect(costsSummaryRun.result.totalVariants).toBe(0);
		expect(costsSummaryRun.dbQueries).toBeLessThanOrEqual(3);
	});
});

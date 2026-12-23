import { Writable } from "node:stream";
import {
	calculateReportTotals,
	MAX_MONEY_CENTS,
	REPORT_MAX_FIXED_EXPENSES,
	REPORT_MAX_LINE_QUANTITY,
} from "@workspace/shared";
import express from "express";
import pino from "pino";
import { pinoHttp } from "pino-http";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import {
	createDbRequestMetrics,
	getRequestDbMetrics,
	measureDbQueries,
	runWithDbMetrics,
} from "../../lib/db-metrics";
import { prisma } from "../../lib/prisma";
import { generateUuidV7 } from "../../lib/uuid";
import { errorHandler } from "../../middlewares/error-handler";
import { getReportCostsSummary } from "./reports.costs";
import { getReportOrdersSummary } from "./reports.orders";
import { reportsRoutes } from "./reports.routes";
import { createReport, listReports } from "./reports.service";
import {
	completeReport,
	createReportFixedExpense,
	deleteReportFixedExpense,
	updateReportFixedExpense,
} from "./reports.summary";

describe("report fixed expenses, summary, complete, and delete (R5)", () => {
	let userId: string;
	let outsiderId: string;
	let wsId: string;
	let otherWsId: string;
	let testApp: express.Express;

	let brandId: string;
	let categoryId: string;
	let variantTypeId: string;
	let productId: string;
	let variantId: string;

	beforeAll(async () => {
		userId = generateUuidV7();
		outsiderId = generateUuidV7();
		wsId = generateUuidV7();
		otherWsId = generateUuidV7();

		await prisma.user.createMany({
			data: [
				{
					id: userId,
					name: "Summary User",
					email: `summary-${userId}@test.local`,
					emailVerified: true,
				},
				{
					id: outsiderId,
					name: "Summary Outsider",
					email: `summary-out-${outsiderId}@test.local`,
					emailVerified: true,
				},
			],
		});

		await prisma.profile.createMany({
			data: [
				{
					userId,
					accountType: "INDIVIDUAL",
					firstName: "Summary",
					lastName: "User",
					jobRole: "founder",
					industry: "ecommerce",
				},
				{
					userId: outsiderId,
					accountType: "INDIVIDUAL",
					firstName: "Summary",
					lastName: "Outsider",
					jobRole: "founder",
					industry: "ecommerce",
				},
			],
		});

		await prisma.workspace.createMany({
			data: [
				{ id: wsId, name: "Summary WS", createdById: userId },
				{ id: otherWsId, name: "Other Summary WS", createdById: outsiderId },
			],
		});

		await prisma.workspaceMember.create({
			data: { workspaceId: wsId, userId, role: "ADMIN" },
		});

		brandId = generateUuidV7();
		categoryId = generateUuidV7();
		variantTypeId = generateUuidV7();
		productId = generateUuidV7();
		variantId = generateUuidV7();

		await prisma.brand.create({
			data: {
				id: brandId,
				workspaceId: wsId,
				name: "Unassigned",
				nameKey: "unassigned",
				createdById: userId,
			},
		});
		await prisma.productCategory.create({
			data: {
				id: categoryId,
				workspaceId: wsId,
				name: "Unassigned",
				nameKey: "unassigned",
				createdById: userId,
			},
		});
		await prisma.variantType.create({
			data: {
				id: variantTypeId,
				workspaceId: wsId,
				name: "Unassigned",
				nameKey: "unassigned",
				createdById: userId,
			},
		});
		await prisma.product.createMany({
			data: [
				{
					id: productId,
					workspaceId: wsId,
					name: "Summary Widget",
					brandId,
					productCategoryId: categoryId,
					salesChannel: "AMAZON",
					fulfillment: "FBA",
					upc: null,
					createdById: userId,
				},
			],
		});
		await prisma.variant.createMany({
			data: [
				{
					id: variantId,
					workspaceId: wsId,
					productId,
					variantTypeId,
					name: "Default",
					sku: "SUM-SKU-1",
					skuKey: "sum-sku-1",
					sellingPrice: 5000,
					shippingCharged: 0,
					cogs: 1000,
					prepAndLabel: 100,
					channelInbound: 0,
					shippingCost: 200,
					inboundWarehouse: 0,
					otherCosts: 0,
					position: 0,
				},
			],
		});

		testApp = express();
		testApp.use((req, res, next) => {
			const headerUser = req.header("x-test-user-id");
			if (headerUser) {
				res.locals.authUser = { id: headerUser };
			}
			next();
		});
		testApp.use("/api/workspaces/:workspaceId/reports", reportsRoutes);
		testApp.use(errorHandler);
	});

	afterAll(async () => {
		await prisma.workspace.deleteMany({
			where: { id: { in: [wsId, otherWsId] } },
		});
		await prisma.user.deleteMany({
			where: { id: { in: [userId, outsiderId] } },
		});
	});

	async function createCompletedDraftReport(opts?: {
		name?: string;
		salesChannel?: "AMAZON" | "SHOPIFY" | "WALMART";
		withLines?: Array<{
			orderId: string;
			status: string;
			statusKey: string;
			quantity: number;
			priceCents: number;
			discountCents?: number;
			incentiveCents?: number;
		}>;
		salesPriceCents?: number;
		cogs?: number;
	}) {
		const report = await createReport(prisma, {
			userId,
			workspaceId: wsId,
			input: {
				name: opts?.name ?? `Summary Report ${generateUuidV7().slice(0, 8)}`,
				salesChannel: opts?.salesChannel ?? "AMAZON",
				dateFrom: "2026-01-01",
				dateTo: "2026-01-31",
			},
		});

		const importId = generateUuidV7();
		await prisma.reportImport.create({
			data: {
				id: importId,
				reportId: report.id,
				workspaceId: wsId,
				createdById: userId,
				status: "COMPLETED",
				phase: "COMPLETED",
				mapping: {},
			},
		});

		const lines = opts?.withLines ?? [
			{
				orderId: `ORD-${generateUuidV7()}`,
				status: "Delivered",
				statusKey: "delivered",
				quantity: 2,
				priceCents: 5000,
				discountCents: 200,
				incentiveCents: 100,
			},
			{
				orderId: `ORD-${generateUuidV7()}`,
				status: "Cancelled",
				statusKey: "cancelled",
				quantity: 1,
				priceCents: 5000,
				discountCents: 0,
				incentiveCents: 0,
			},
		];

		if (lines.length > 0) {
			await prisma.reportVariantCost.create({
				data: {
					id: generateUuidV7(),
					reportId: report.id,
					workspaceId: wsId,
					variantId,
					salesPriceCents: opts?.salesPriceCents ?? 5000,
					cogs: opts?.cogs ?? 1000,
					prepAndLabel: 100,
					channelInbound: 0,
					shippingCost: 200,
					inboundWarehouse: 0,
					otherCosts: 0,
				},
			});

			await prisma.reportOrderLine.createMany({
				data: lines.map((line) => ({
					id: generateUuidV7(),
					reportId: report.id,
					workspaceId: wsId,
					salesChannel: opts?.salesChannel ?? "AMAZON",
					importId,
					orderId: line.orderId,
					orderDate: new Date("2026-01-15T00:00:00Z"),
					status: line.status,
					statusKey: line.statusKey,
					productName: "Summary Widget",
					productNameKey: "summary widget",
					sku: "SUM-SKU-1",
					skuKey: "sum-sku-1",
					variantId,
					quantity: line.quantity,
					priceCents: line.priceCents,
					discountCents: line.discountCents ?? 0,
					incentiveCents: line.incentiveCents ?? 0,
				})),
			});
		}

		return { report, importId };
	}

	it("creates, lists, updates, and deletes fixed expenses with ordering", async () => {
		const { report } = await createCompletedDraftReport();

		const createRes1 = await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses`)
			.set("x-test-user-id", userId)
			.send({ name: "Software", amount: 1500 });
		expect(createRes1.status).toBe(201);
		expect(createRes1.body.data).toMatchObject({
			reportId: report.id,
			name: "Software",
			amountCents: 1500,
		});

		const createRes2 = await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses`)
			.set("x-test-user-id", userId)
			.send({ name: "Warehouse Rent", amount: 50000 });
		expect(createRes2.status).toBe(201);

		const listRes = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses`)
			.set("x-test-user-id", userId);
		expect(listRes.status).toBe(200);
		expect(listRes.body.data.map((e: { name: string }) => e.name)).toEqual([
			"Software",
			"Warehouse Rent",
		]);

		const expenseId = createRes1.body.data.id as string;
		const patchRes = await request(testApp)
			.patch(
				`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses/${expenseId}`,
			)
			.set("x-test-user-id", userId)
			.send({ name: "Software Pro", amount: 2500 });
		expect(patchRes.status).toBe(200);
		expect(patchRes.body.data).toMatchObject({
			id: expenseId,
			name: "Software Pro",
			amountCents: 2500,
		});

		const delRes = await request(testApp)
			.delete(
				`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses/${expenseId}`,
			)
			.set("x-test-user-id", userId);
		expect(delRes.status).toBe(204);

		const listAfter = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses`)
			.set("x-test-user-id", userId);
		expect(listAfter.body.data).toHaveLength(1);
		expect(listAfter.body.data[0].name).toBe("Warehouse Rent");
	});

	it("rejects invalid fixed expense inputs (empty name, over 100 chars, negative, over cap, unknown field, empty PATCH)", async () => {
		const { report } = await createCompletedDraftReport();
		const created = await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses`)
			.set("x-test-user-id", userId)
			.send({ name: "Valid", amount: 100 });
		const expenseId = created.body.data.id as string;

		for (const bad of [
			{ name: "   ", amount: 100 },
			{ name: "a".repeat(101), amount: 100 },
			{ name: "Neg", amount: -1 },
			{ name: "Cap", amount: MAX_MONEY_CENTS + 1 },
			{ name: "Extra", amount: 100, unknown: 1 },
		]) {
			const res = await request(testApp)
				.post(`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses`)
				.set("x-test-user-id", userId)
				.send(bad);
			expect(res.status).toBe(400);
		}

		const emptyPatch = await request(testApp)
			.patch(
				`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses/${expenseId}`,
			)
			.set("x-test-user-id", userId)
			.send({});
		expect(emptyPatch.status).toBe(400);
	});

	it("enforces the 100 fixed expense limit under 5 parallel POST requests starting at 99", async () => {
		const { report, importId } = await createCompletedDraftReport();
		expect(importId).toBeTruthy();

		await prisma.reportFixedExpense.createMany({
			data: Array.from({ length: REPORT_MAX_FIXED_EXPENSES - 1 }, (_, idx) => ({
				id: generateUuidV7(),
				reportId: report.id,
				workspaceId: wsId,
				name: `Expense ${idx + 1}`,
				amountCents: 100,
			})),
		});

		const results = await Promise.all(
			Array.from({ length: 5 }, (_, idx) =>
				request(testApp)
					.post(`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses`)
					.set("x-test-user-id", userId)
					.send({ name: `Race Expense ${idx}`, amount: 500 }),
			),
		);

		const createdCount = results.filter((r) => r.status === 201).length;
		const rejectedCount = results.filter((r) => r.status === 400).length;
		expect(createdCount).toBe(1);
		expect(rejectedCount).toBe(4);

		const totalInDb = await prisma.reportFixedExpense.count({
			where: { reportId: report.id },
		});
		expect(totalInDb).toBe(REPORT_MAX_FIXED_EXPENSES);
	});

	it("validates PATCH /summary-inputs (valid updates, negative, over cap, empty body, unknown field)", async () => {
		const { report } = await createCompletedDraftReport();

		const okRes = await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${report.id}/summary-inputs`)
			.set("x-test-user-id", userId)
			.send({ canadaProfitsCents: 1200, reimbursementsInputCents: 300 });
		expect(okRes.status).toBe(200);
		expect(okRes.body.data.canadaProfitsCents).toBe(1200);
		expect(okRes.body.data.reimbursementsInputCents).toBe(300);

		for (const bad of [
			{},
			{ canadaProfitsCents: -1 },
			{ reimbursementsInputCents: MAX_MONEY_CENTS + 1 },
			{ canadaProfitsCents: 100, extraField: 1 },
		]) {
			const res = await request(testApp)
				.patch(`/api/workspaces/${wsId}/reports/${report.id}/summary-inputs`)
				.set("x-test-user-id", userId)
				.send(bad);
			expect(res.status).toBe(400);
		}
	});

	it("computes live summary matching Step 2 totalSales, Step 3 totalCost, and calculateReportTotals (including a cancelled line)", async () => {
		const { report } = await createCompletedDraftReport();
		await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses`)
			.set("x-test-user-id", userId)
			.send({ name: "Ads", amount: 500 });
		await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${report.id}/summary-inputs`)
			.set("x-test-user-id", userId)
			.send({ canadaProfitsCents: 400, reimbursementsInputCents: 200 });

		const [ordersSummary, costsSummary, summaryRes] = await Promise.all([
			getReportOrdersSummary(prisma, {
				userId,
				workspaceId: wsId,
				reportId: report.id,
			}),
			getReportCostsSummary(prisma, {
				userId,
				workspaceId: wsId,
				reportId: report.id,
			}),
			request(testApp)
				.get(`/api/workspaces/${wsId}/reports/${report.id}/summary`)
				.set("x-test-user-id", userId),
		]);

		expect(summaryRes.status).toBe(200);
		const summary = summaryRes.body.data;
		// Line 1: (5000*2 - 200 + 100) = 9900; Line 2 (cancelled): -5000 => totalSales = 4900
		expect(ordersSummary.totalSales).toBe(4900);
		expect(summary.totals.totalSales).toBe(ordersSummary.totalSales);
		// Signed units = 2 - 1 = 1; unitTotalCost = 1000 + 100 + 200 + sellerFee(5000*15% = 750) = 2050
		expect(costsSummary.totalCostCents).toBe(2050);
		expect(summary.totals.totalCost).toBe(costsSummary.totalCostCents);

		const expected = calculateReportTotals({
			totalSales: 4900,
			totalCost: 2050,
			canadaProfits: 400,
			reimbursementsInput: 200,
			fixedExpenses: 500,
		});
		expect(summary.totals).toEqual({
			totalSales: 4900,
			reimbursements: expected.reimbursements,
			totalIncome: expected.totalIncome,
			operatingExpense: expected.operatingExpense,
			fixedExpenses: 500,
			totalCost: 2050,
			netProfit: expected.netProfit,
			netProfitPercent: expected.netProfitPercent,
		});
	});

	it("returns null netProfitPercent when operatingExpense is zero or negative, and handles negative netProfit and exact half rounding", async () => {
		// 1. Zero operating expense -> null percent
		const { report: zeroReport } = await createCompletedDraftReport({
			withLines: [
				{
					orderId: "ZERO-1",
					status: "Delivered",
					statusKey: "delivered",
					quantity: 1,
					priceCents: 0,
				},
			],
			salesPriceCents: 0,
			cogs: 0,
		});
		await prisma.reportVariantCost.updateMany({
			where: { reportId: zeroReport.id },
			data: { prepAndLabel: 0, shippingCost: 0 },
		});
		const zeroSummary = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${zeroReport.id}/summary`)
			.set("x-test-user-id", userId);
		expect(zeroSummary.status).toBe(200);
		expect(zeroSummary.body.data.totals.operatingExpense).toBe(0);
		expect(zeroSummary.body.data.totals.netProfitPercent).toBeNull();

		// 2. Negative operating expense (cancelled units) -> null percent
		const { report: negOpReport } = await createCompletedDraftReport({
			withLines: [
				{
					orderId: "NEGOP-1",
					status: "Cancelled",
					statusKey: "cancelled",
					quantity: 2,
					priceCents: 1000,
				},
			],
		});
		const negOpSummary = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${negOpReport.id}/summary`)
			.set("x-test-user-id", userId);
		expect(negOpSummary.body.data.totals.operatingExpense).toBeLessThan(0);
		expect(negOpSummary.body.data.totals.netProfitPercent).toBeNull();

		// 3. Exact half rounding (0.005% -> 0.01% and negative -0.005% -> -0.01%)
		// operatingExpense = 20000 cents, netProfit = 1 cent -> 1/20000 * 100 = 0.005% -> 0.01%
		const { report: halfReport } = await createCompletedDraftReport({
			withLines: [
				{
					orderId: "HALF-1",
					status: "Delivered",
					statusKey: "delivered",
					quantity: 1,
					priceCents: 20001,
				},
			],
			salesPriceCents: 0,
			cogs: 20000,
		});
		await prisma.reportVariantCost.updateMany({
			where: { reportId: halfReport.id },
			data: { prepAndLabel: 0, shippingCost: 0 },
		});
		const halfSummary = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${halfReport.id}/summary`)
			.set("x-test-user-id", userId);
		expect(halfSummary.body.data.totals.operatingExpense).toBe(20000);
		expect(halfSummary.body.data.totals.netProfit).toBe(1);
		expect(halfSummary.body.data.totals.netProfitPercent).toBe(0.01);

		// Negative netProfit exact half: totalSales = 19999, operatingExpense = 20000 -> netProfit = -1 -> -0.01%
		await prisma.reportOrderLine.updateMany({
			where: { reportId: halfReport.id },
			data: { priceCents: 19999 },
		});
		const negHalfSummary = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${halfReport.id}/summary`)
			.set("x-test-user-id", userId);
		expect(negHalfSummary.body.data.totals.netProfit).toBe(-1);
		expect(negHalfSummary.body.data.totals.netProfitPercent).toBe(-0.01);
	});

	it("handles maximum money and quantity values across lines without Postgres bigint overflow, throwing RangeError -> 500 above safe integer", async () => {
		// 1 line at max qty * max money = 10^13 (safe in JS & numeric)
		const { report: safeReport } = await createCompletedDraftReport({
			withLines: [
				{
					orderId: "MAX-SAFE",
					status: "Delivered",
					statusKey: "delivered",
					quantity: REPORT_MAX_LINE_QUANTITY,
					priceCents: MAX_MONEY_CENTS,
				},
			],
		});
		const safeRes = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${safeReport.id}/summary`)
			.set("x-test-user-id", userId);
		expect(safeRes.status).toBe(200);
		expect(safeRes.body.data.totals.totalSales).toBe(
			REPORT_MAX_LINE_QUANTITY * MAX_MONEY_CENTS,
		);

		// 1,000 lines at max qty * max money = 10^16 (> Number.MAX_SAFE_INTEGER 9.007e15,
		// and 200,000 lines would cross 9.2e18 bigint if summed as bigint; numeric handles both)
		const { report: overflowReport, importId } =
			await createCompletedDraftReport({ withLines: [] });
		await prisma.reportVariantCost.create({
			data: {
				id: generateUuidV7(),
				reportId: overflowReport.id,
				workspaceId: wsId,
				variantId,
				salesPriceCents: MAX_MONEY_CENTS,
				cogs: MAX_MONEY_CENTS,
				prepAndLabel: 0,
				channelInbound: 0,
				shippingCost: 0,
				inboundWarehouse: 0,
				otherCosts: 0,
			},
		});
		await prisma.reportOrderLine.createMany({
			data: Array.from({ length: 1_000 }, (_, i) => ({
				id: generateUuidV7(),
				reportId: overflowReport.id,
				workspaceId: wsId,
				salesChannel: "AMAZON" as const,
				importId,
				orderId: `OVR-${i}`,
				orderDate: new Date("2026-01-15T00:00:00Z"),
				status: "Delivered",
				statusKey: "delivered",
				productName: "Summary Widget",
				productNameKey: "summary widget",
				sku: "SUM-SKU-1",
				skuKey: "sum-sku-1",
				variantId,
				quantity: REPORT_MAX_LINE_QUANTITY,
				priceCents: MAX_MONEY_CENTS,
				discountCents: 0,
				incentiveCents: 0,
			})),
		});

		const overflowRes = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${overflowReport.id}/summary`)
			.set("x-test-user-id", userId);
		expect(overflowRes.status).toBe(500);
	});

	it("completes report into DONE snapshot, preserves snapshot after catalog edits, and exposes snapshot totals in DONE summary and list (null for DRAFT)", async () => {
		const { report: draftReport } = await createCompletedDraftReport({
			name: "Draft Listed Report",
		});
		const { report: doneReport } = await createCompletedDraftReport({
			name: "Done Listed Report",
		});

		await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${doneReport.id}/fixed-expenses`)
			.set("x-test-user-id", userId)
			.send({ name: "Rent", amount: 500 });
		await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${doneReport.id}/summary-inputs`)
			.set("x-test-user-id", userId)
			.send({ canadaProfitsCents: 300, reimbursementsInputCents: 100 });

		const liveBefore = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${doneReport.id}/summary`)
			.set("x-test-user-id", userId);

		const completeRes = await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${doneReport.id}/complete`)
			.set("x-test-user-id", userId);
		expect(completeRes.status).toBe(200);
		expect(completeRes.body.data.status).toBe("DONE");

		// Mutate catalog variant to prove DONE snapshot is unaffected
		await prisma.variant.update({
			where: { id: variantId },
			data: { cogs: 99999, sellingPrice: 99999 },
		});

		const doneSummaryRes = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${doneReport.id}/summary`)
			.set("x-test-user-id", userId);
		expect(doneSummaryRes.status).toBe(200);
		expect(doneSummaryRes.body.data.totals).toEqual(
			liveBefore.body.data.totals,
		);
		expect(doneSummaryRes.body.data.doneAt).toBeTruthy();

		const list = await listReports(prisma, {
			userId,
			workspaceId: wsId,
			query: { page: 1, pageSize: 50, sortBy: "createdAt", sortDir: "desc" },
		});
		const draftItem = list.items.find((i) => i.id === draftReport.id);
		const doneItem = list.items.find((i) => i.id === doneReport.id);
		expect(draftItem?.totals).toBeNull();
		expect(doneItem?.totals).toEqual(liveBefore.body.data.totals);

		// Restore catalog variant
		await prisma.variant.update({
			where: { id: variantId },
			data: { cogs: 1000, sellingPrice: 5000 },
		});
	});

	it("returns 409 on complete with zero order lines, on complete twice, and on every write when DONE or import is not COMPLETED", async () => {
		const { report: emptyReport } = await createCompletedDraftReport({
			withLines: [],
		});
		const zeroComplete = await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${emptyReport.id}/complete`)
			.set("x-test-user-id", userId);
		expect(zeroComplete.status).toBe(409);

		const { report: doneReport } = await createCompletedDraftReport();
		const expenseRes = await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${doneReport.id}/fixed-expenses`)
			.set("x-test-user-id", userId)
			.send({ name: "Fee", amount: 100 });
		const expenseId = expenseRes.body.data.id as string;
		const line = await prisma.reportOrderLine.findFirstOrThrow({
			where: { reportId: doneReport.id },
		});

		expect(
			(
				await request(testApp)
					.post(`/api/workspaces/${wsId}/reports/${doneReport.id}/complete`)
					.set("x-test-user-id", userId)
			).status,
		).toBe(200);

		// Complete twice -> 409
		expect(
			(
				await request(testApp)
					.post(`/api/workspaces/${wsId}/reports/${doneReport.id}/complete`)
					.set("x-test-user-id", userId)
			).status,
		).toBe(409);

		// Every write returns 409 on DONE
		expect(
			(
				await request(testApp)
					.patch(
						`/api/workspaces/${wsId}/reports/${doneReport.id}/costs/${variantId}`,
					)
					.set("x-test-user-id", userId)
					.send({ cogs: 2000 })
			).status,
		).toBe(409);
		expect(
			(
				await request(testApp)
					.delete(
						`/api/workspaces/${wsId}/reports/${doneReport.id}/orders/${line.id}`,
					)
					.set("x-test-user-id", userId)
			).status,
		).toBe(409);
		expect(
			(
				await request(testApp)
					.post(
						`/api/workspaces/${wsId}/reports/${doneReport.id}/fixed-expenses`,
					)
					.set("x-test-user-id", userId)
					.send({ name: "Another", amount: 100 })
			).status,
		).toBe(409);
		expect(
			(
				await request(testApp)
					.patch(
						`/api/workspaces/${wsId}/reports/${doneReport.id}/fixed-expenses/${expenseId}`,
					)
					.set("x-test-user-id", userId)
					.send({ amount: 200 })
			).status,
		).toBe(409);
		expect(
			(
				await request(testApp)
					.delete(
						`/api/workspaces/${wsId}/reports/${doneReport.id}/fixed-expenses/${expenseId}`,
					)
					.set("x-test-user-id", userId)
			).status,
		).toBe(409);
		expect(
			(
				await request(testApp)
					.patch(
						`/api/workspaces/${wsId}/reports/${doneReport.id}/summary-inputs`,
					)
					.set("x-test-user-id", userId)
					.send({ canadaProfitsCents: 10 })
			).status,
		).toBe(409);

		// Latest import not COMPLETED -> 409
		const { report: readyReport, importId: readyImportId } =
			await createCompletedDraftReport();
		await prisma.reportImport.update({
			where: { id: readyImportId },
			data: { status: "READY" },
		});
		expect(
			(
				await request(testApp)
					.post(`/api/workspaces/${wsId}/reports/${readyReport.id}/complete`)
					.set("x-test-user-id", userId)
			).status,
		).toBe(409);
		expect(
			(
				await request(testApp)
					.post(
						`/api/workspaces/${wsId}/reports/${readyReport.id}/fixed-expenses`,
					)
					.set("x-test-user-id", userId)
					.send({ name: "Blocked", amount: 100 })
			).status,
		).toBe(409);
		expect(
			(
				await request(testApp)
					.patch(
						`/api/workspaces/${wsId}/reports/${readyReport.id}/summary-inputs`,
					)
					.set("x-test-user-id", userId)
					.send({ canadaProfitsCents: 10 })
			).status,
		).toBe(409);
	});

	it("concurrency: complete racing with held cost PATCH, line delete, fixed expense edit, and inputs PATCH never stores an inconsistent snapshot", async () => {
		const { report } = await createCompletedDraftReport();
		const expenseRes = await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses`)
			.set("x-test-user-id", userId)
			.send({ name: "Shipping Box", amount: 100 });
		const expenseId = expenseRes.body.data.id as string;
		const lines = await prisma.reportOrderLine.findMany({
			where: { reportId: report.id },
		});
		const lineToDelete = lines[1];
		expect(lineToDelete).toBeDefined();

		// Force deterministic interleaving: hold a FOR SHARE transaction that updates cogs
		// and pauses before committing while completeReport starts mid-flight.
		let releaseEditTx!: () => void;
		const editEnteredPromise = new Promise<void>((resolve) => {
			releaseEditTx = resolve;
		});

		const heldCostPatchPromise = prisma.$transaction(async (tx) => {
			await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '3000ms'");
			await tx.$queryRaw`
				SELECT "id" FROM "report"
				WHERE "id" = ${report.id}::uuid AND "workspaceId" = ${wsId}::uuid
				FOR SHARE
			`;
			await tx.$executeRaw`
				UPDATE "report_variant_cost"
				SET "cogs" = 2500
				WHERE "reportId" = ${report.id}::uuid AND "variantId" = ${variantId}::uuid
			`;
			releaseEditTx();
			await new Promise((resolve) => setTimeout(resolve, 150));
		});

		await editEnteredPromise;

		const [completeRes, lineRes, expRes, inputsRes] = await Promise.all([
			request(testApp)
				.post(`/api/workspaces/${wsId}/reports/${report.id}/complete`)
				.set("x-test-user-id", userId),
			request(testApp)
				.delete(
					`/api/workspaces/${wsId}/reports/${report.id}/orders/${lineToDelete?.id}`,
				)
				.set("x-test-user-id", userId),
			request(testApp)
				.patch(
					`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses/${expenseId}`,
				)
				.set("x-test-user-id", userId)
				.send({ amount: 900 }),
			request(testApp)
				.patch(`/api/workspaces/${wsId}/reports/${report.id}/summary-inputs`)
				.set("x-test-user-id", userId)
				.send({ canadaProfitsCents: 700 }),
		]);
		await heldCostPatchPromise;

		expect(completeRes.status).toBe(200);
		for (const res of [lineRes, expRes, inputsRes]) {
			expect([200, 204, 409]).toContain(res.status);
		}

		// Recompute totals from the final committed DB state and compare with DONE snapshot
		const [finalReport, finalOrders, finalCosts, finalExpenses] =
			await Promise.all([
				prisma.report.findUniqueOrThrow({ where: { id: report.id } }),
				getReportOrdersSummary(prisma, {
					userId,
					workspaceId: wsId,
					reportId: report.id,
				}),
				getReportCostsSummary(prisma, {
					userId,
					workspaceId: wsId,
					reportId: report.id,
				}),
				prisma.reportFixedExpense.findMany({
					where: { reportId: report.id },
				}),
			]);

		const fixedSum = finalExpenses.reduce((acc, e) => acc + e.amountCents, 0);
		const expected = calculateReportTotals({
			totalSales: finalOrders.totalSales,
			totalCost: finalCosts.totalCostCents,
			canadaProfits: finalReport.canadaProfitsCents,
			reimbursementsInput: finalReport.reimbursementsInputCents,
			fixedExpenses: fixedSum,
		});

		expect(Number(finalReport.totalSalesCents)).toBe(finalOrders.totalSales);
		expect(Number(finalReport.totalCostCents)).toBe(finalCosts.totalCostCents);
		expect(Number(finalReport.fixedExpensesCents)).toBe(fixedSum);
		expect(Number(finalReport.netProfitCents)).toBe(expected.netProfit);
	});

	it("concurrency: delete report racing with edits does not deadlock", async () => {
		const { report } = await createCompletedDraftReport();
		const results = await Promise.all([
			request(testApp)
				.delete(`/api/workspaces/${wsId}/reports/${report.id}`)
				.set("x-test-user-id", userId),
			request(testApp)
				.patch(
					`/api/workspaces/${wsId}/reports/${report.id}/costs/${variantId}`,
				)
				.set("x-test-user-id", userId)
				.send({ cogs: 3333 }),
			request(testApp)
				.post(`/api/workspaces/${wsId}/reports/${report.id}/fixed-expenses`)
				.set("x-test-user-id", userId)
				.send({ name: "Race", amount: 50 }),
		]);

		expect(results[0].status).toBe(204);
		expect([200, 404]).toContain(results[1].status);
		expect([201, 404]).toContain(results[2].status);
	});

	it("deletes DRAFT and DONE reports (cascading lines, costs, expenses, imports, staging), keeps catalog products/variants, and allows re-import of the same orders", async () => {
		const orderId = `REIMP-${generateUuidV7().slice(0, 8)}`;
		const { report: draftReport, importId } = await createCompletedDraftReport({
			withLines: [
				{
					orderId,
					status: "Delivered",
					statusKey: "delivered",
					quantity: 1,
					priceCents: 2000,
				},
			],
		});
		await prisma.reportImportRow.create({
			data: {
				importId,
				rowNumber: 1,
				orderId,
				orderDate: new Date("2026-01-15T00:00:00Z"),
				status: "Delivered",
				statusKey: "delivered",
				productName: "Summary Widget",
				productNameKey: "summary widget",
				sku: "SUM-SKU-1",
				skuKey: "sum-sku-1",
				quantity: 1,
				priceCents: 2000,
				discountCents: 0,
				incentiveCents: 0,
				rowState: "OK",
			},
		});
		await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${draftReport.id}/fixed-expenses`)
			.set("x-test-user-id", userId)
			.send({ name: "Temp", amount: 100 });

		const delDraft = await request(testApp)
			.delete(`/api/workspaces/${wsId}/reports/${draftReport.id}`)
			.set("x-test-user-id", userId);
		expect(delDraft.status).toBe(204);

		// Catalog product and variant still exist
		expect(
			await prisma.product.findUnique({ where: { id: productId } }),
		).not.toBeNull();
		expect(
			await prisma.variant.findUnique({ where: { id: variantId } }),
		).not.toBeNull();

		// Same order can be imported again in a new report, completed to DONE, and deleted
		const { report: doneReport } = await createCompletedDraftReport({
			withLines: [
				{
					orderId,
					status: "Delivered",
					statusKey: "delivered",
					quantity: 1,
					priceCents: 2000,
				},
			],
		});
		await request(testApp)
			.post(`/api/workspaces/${wsId}/reports/${doneReport.id}/complete`)
			.set("x-test-user-id", userId);

		const delDone = await request(testApp)
			.delete(`/api/workspaces/${wsId}/reports/${doneReport.id}`)
			.set("x-test-user-id", userId);
		expect(delDone.status).toBe(204);
	});

	it("returns 409 when deleting a report whose latest import is UPLOADING or FINALIZING", async () => {
		const { report, importId } = await createCompletedDraftReport();
		for (const status of ["UPLOADING", "FINALIZING"] as const) {
			await prisma.reportImport.update({
				where: { id: importId },
				data: { status },
			});
			const res = await request(testApp)
				.delete(`/api/workspaces/${wsId}/reports/${report.id}`)
				.set("x-test-user-id", userId);
			expect(res.status).toBe(409);
		}
	});

	it("returns 404 for another workspace's report and 401 for unauthenticated requests", async () => {
		const { report } = await createCompletedDraftReport();

		const crossWsSummary = await request(testApp)
			.get(`/api/workspaces/${otherWsId}/reports/${report.id}/summary`)
			.set("x-test-user-id", userId);
		expect(crossWsSummary.status).toBe(404);

		const crossWsComplete = await request(testApp)
			.post(`/api/workspaces/${otherWsId}/reports/${report.id}/complete`)
			.set("x-test-user-id", userId);
		expect(crossWsComplete.status).toBe(404);

		const crossWsDelete = await request(testApp)
			.delete(`/api/workspaces/${otherWsId}/reports/${report.id}`)
			.set("x-test-user-id", userId);
		expect(crossWsDelete.status).toBe(404);

		const unauth = await request(app).get(
			`/api/workspaces/${wsId}/reports/${report.id}/summary`,
		);
		expect(crossWsDelete.status).toBe(404);
		expect(unauth.status).toBe(401);
	});

	it("query budget: completeReport executes at most 5 DB queries including BEGIN and COMMIT", async () => {
		const { report } = await createCompletedDraftReport();

		const { result, dbQueries, dbMs } = await measureDbQueries(() =>
			completeReport(prisma, {
				userId,
				workspaceId: wsId,
				reportId: report.id,
			}),
		);

		expect(result.status).toBe("DONE");
		expect(dbQueries).toBeGreaterThanOrEqual(4);
		expect(dbQueries).toBeLessThanOrEqual(5);
		expect(dbMs).toBeGreaterThanOrEqual(0);
	});

	it("query budget: fixed-expense create, update, and delete each execute <= 2 DB queries (no BEGIN/COMMIT)", async () => {
		const { report } = await createCompletedDraftReport();

		const createRun = await measureDbQueries(() =>
			createReportFixedExpense(prisma, {
				userId,
				workspaceId: wsId,
				reportId: report.id,
				input: { name: "Budget Rent", amount: 1200 },
			}),
		);
		expect(createRun.dbQueries).toBeLessThanOrEqual(2);

		const updateRun = await measureDbQueries(() =>
			updateReportFixedExpense(prisma, {
				userId,
				workspaceId: wsId,
				reportId: report.id,
				expenseId: createRun.result.id,
				input: { amount: 1500 },
			}),
		);
		expect(updateRun.result.amountCents).toBe(1500);
		expect(updateRun.dbQueries).toBeLessThanOrEqual(2);

		const deleteRun = await measureDbQueries(() =>
			deleteReportFixedExpense(prisma, {
				userId,
				workspaceId: wsId,
				reportId: report.id,
				expenseId: createRun.result.id,
			}),
		);
		expect(deleteRun.dbQueries).toBeLessThanOrEqual(2);
	});

	it("logs dbQueries and dbMs on pino-http log lines for DB-backed requests", async () => {
		const { report } = await createCompletedDraftReport();
		const dbChunks: string[] = [];
		const dbStream = new Writable({
			write(chunk, _encoding, callback) {
				dbChunks.push(chunk.toString("utf8"));
				callback();
			},
		});
		const instrumentedApp = express();
		let capturedMetrics: { dbQueries: number; dbMs: number } | undefined;
		instrumentedApp.use((req, _res, next) => {
			const metrics = createDbRequestMetrics(req);
			capturedMetrics = metrics;
			runWithDbMetrics(metrics, next);
		});
		instrumentedApp.use(
			pinoHttp({
				logger: pino({ level: "info" }, dbStream),
				customSuccessObject: (req, _res, val: Record<string, unknown>) => ({
					...val,
					...getRequestDbMetrics(req),
				}),
			}),
		);
		instrumentedApp.use((req, res, next) => {
			res.locals.authUser = { id: String(req.headers["x-test-user-id"]) };
			next();
		});
		instrumentedApp.use("/api/workspaces/:workspaceId/reports", reportsRoutes);

		const summaryRes = await request(instrumentedApp)
			.get(`/api/workspaces/${wsId}/reports/${report.id}/summary`)
			.set("x-test-user-id", userId);
		expect(summaryRes.status).toBe(200);

		const logLines = dbChunks
			.join("")
			.trim()
			.split("\n")
			.filter(Boolean)
			.map((line) => JSON.parse(line) as Record<string, unknown>);
		const reqLog = logLines.find((entry) => entry.msg === "request completed");
		expect(capturedMetrics?.dbQueries).toBeGreaterThan(0);
		expect(reqLog).toBeDefined();
		expect(Number(reqLog?.dbQueries)).toBeGreaterThan(0);
		expect(Number(reqLog?.dbMs)).toBeGreaterThan(0);
	});
});

import {
	calculateReportVariantUnitCost,
	MAX_MONEY_CENTS,
} from "@workspace/shared";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { measureDbQueries } from "../../lib/db-metrics";
import { prisma } from "../../lib/prisma";
import { generateUuidV7 } from "../../lib/uuid";
import { errorHandler } from "../../middlewares/error-handler";
import { REPORT_CSV_HEADERS } from "../../scripts/generate-report-csv";
import {
	getReportCostsSummary,
	listReportCosts,
	patchReportVariantCost,
} from "./reports.costs";
import { deleteReportOrderLine, listReportOrders } from "./reports.orders";
import { reportsRoutes } from "./reports.routes";
import { createReport } from "./reports.service";

const FULL_MAPPING = {
	orderId: 0,
	orderDate: 1,
	orderStatus: 3,
	productName: 4,
	asin: 5,
	quantity: 6,
	itemPrice: 7,
	discount: 8,
	walmartIncentive: 9,
	variantName: 10,
	variantType: 11,
	sku: 12,
	fulfillmentType: 13,
};

describe("report variant costs (Step 3 /costs, /costs/summary, PATCH /costs/:variantId)", () => {
	let userId: string;
	let secondMemberId: string;
	let outsiderId: string;
	let wsId: string;
	let otherWsId: string;
	let testApp: express.Express;

	let brandId: string;
	let categoryId: string;
	let variantTypeId: string;
	let productAlphaId: string;
	let productBetaId: string;
	let v1Id: string;
	let v2Id: string;
	let v3DeletedId: string;

	let emptyReportId: string;
	let mainReportId: string;
	let mainImportId: string;
	let secondaryReportId: string;
	let v2Line1Id: string;

	beforeAll(async () => {
		expect(REPORT_CSV_HEADERS.length).toBe(14);
		userId = generateUuidV7();
		secondMemberId = generateUuidV7();
		outsiderId = generateUuidV7();
		wsId = generateUuidV7();
		otherWsId = generateUuidV7();

		await prisma.user.createMany({
			data: [
				{
					id: userId,
					name: "Costs User",
					email: `costs-${userId}@test.local`,
					emailVerified: true,
				},
				{
					id: secondMemberId,
					name: "Costs Member 2",
					email: `costs-m2-${secondMemberId}@test.local`,
					emailVerified: true,
				},
				{
					id: outsiderId,
					name: "Costs Outsider",
					email: `costs-out-${outsiderId}@test.local`,
					emailVerified: true,
				},
			],
		});
		await prisma.profile.createMany({
			data: [
				{
					userId,
					accountType: "INDIVIDUAL",
					firstName: "Costs",
					lastName: "User",
					jobRole: "founder",
					industry: "ecommerce",
				},
				{
					userId: secondMemberId,
					accountType: "INDIVIDUAL",
					firstName: "Costs",
					lastName: "Member2",
					jobRole: "founder",
					industry: "ecommerce",
				},
				{
					userId: outsiderId,
					accountType: "INDIVIDUAL",
					firstName: "Costs",
					lastName: "Outsider",
					jobRole: "founder",
					industry: "ecommerce",
				},
			],
		});
		await prisma.workspace.createMany({
			data: [
				{ id: wsId, name: "Costs WS", createdById: userId },
				{ id: otherWsId, name: "Other Costs WS", createdById: outsiderId },
			],
		});
		await prisma.workspaceMember.createMany({
			data: [
				{ workspaceId: wsId, userId },
				{ workspaceId: wsId, userId: secondMemberId },
				{ workspaceId: otherWsId, userId: outsiderId },
			],
		});

		testApp = express();
		testApp.use((req, res, next) => {
			res.locals.authUser = { id: req.header("x-test-user") ?? userId };
			next();
		});
		testApp.use("/api/workspaces/:workspaceId/reports", reportsRoutes);
		testApp.use(errorHandler);

		const brand = await prisma.brand.create({
			data: {
				workspaceId: wsId,
				name: "CostsBrand",
				nameKey: "costsbrand",
				createdById: userId,
			},
		});
		brandId = brand.id;

		const category = await prisma.productCategory.create({
			data: {
				workspaceId: wsId,
				name: "CostsCat",
				nameKey: "costscat",
				createdById: userId,
			},
		});
		categoryId = category.id;

		const vType = await prisma.variantType.create({
			data: {
				workspaceId: wsId,
				name: "CostsType",
				nameKey: "coststype",
				createdById: userId,
			},
		});
		variantTypeId = vType.id;

		const pAlpha = await prisma.product.create({
			data: {
				workspaceId: wsId,
				name: "Alpha 100% Lamp",
				brandId,
				productCategoryId: categoryId,
				salesChannel: "AMAZON",
				fulfillment: "FBA",
				createdById: userId,
			},
		});
		productAlphaId = pAlpha.id;

		const pBeta = await prisma.product.create({
			data: {
				workspaceId: wsId,
				name: "Beta Desk",
				brandId,
				productCategoryId: categoryId,
				salesChannel: "SHOPIFY",
				fulfillment: "FBM",
				createdById: userId,
				deletedAt: new Date(),
			},
		});
		productBetaId = pBeta.id;

		const v1 = await prisma.variant.create({
			data: {
				workspaceId: wsId,
				productId: productAlphaId,
				name: "Warm_White",
				sku: "SKU-A1",
				skuKey: "sku-a1",
				variantTypeId,
				position: 0,
				sellingPrice: 5000,
				shippingCharged: 0,
				cogs: 1200,
			},
		});
		v1Id = v1.id;

		const v2 = await prisma.variant.create({
			data: {
				workspaceId: wsId,
				productId: productAlphaId,
				name: "Cool Blue",
				sku: "SKU-B2",
				skuKey: "sku-b2",
				variantTypeId,
				position: 1,
				sellingPrice: 3000,
				shippingCharged: 0,
				cogs: 0,
			},
		});
		v2Id = v2.id;

		const v3 = await prisma.variant.create({
			data: {
				workspaceId: wsId,
				productId: productBetaId,
				name: "SoftDeleted Variant",
				sku: "SKU-C3",
				skuKey: "sku-c3",
				variantTypeId,
				position: 0,
				sellingPrice: 4000,
				shippingCharged: 0,
				cogs: 500,
				deletedAt: new Date(),
			},
		});
		v3DeletedId = v3.id;

		const emptyReport = await createReport(prisma, {
			userId,
			workspaceId: wsId,
			input: {
				name: "Empty Costs Report",
				salesChannel: "AMAZON",
				dateFrom: "2026-05-01",
				dateTo: "2026-05-31",
			},
		});
		emptyReportId = emptyReport.id;

		const mainReport = await createReport(prisma, {
			userId,
			workspaceId: wsId,
			input: {
				name: "Main Costs Report",
				salesChannel: "WALMART",
				dateFrom: "2026-05-01",
				dateTo: "2026-05-31",
			},
		});
		mainReportId = mainReport.id;

		const mainImport = await prisma.reportImport.create({
			data: {
				reportId: mainReportId,
				workspaceId: wsId,
				createdById: userId,
				status: "COMPLETED",
				phase: "COMPLETED",
				mapping: FULL_MAPPING,
			},
		});
		mainImportId = mainImport.id;

		const secondaryReport = await createReport(prisma, {
			userId,
			workspaceId: wsId,
			input: {
				name: "Secondary Costs Report",
				salesChannel: "SHOPIFY",
				dateFrom: "2026-05-01",
				dateTo: "2026-05-31",
			},
		});
		secondaryReportId = secondaryReport.id;

		await prisma.reportImport.create({
			data: {
				reportId: secondaryReportId,
				workspaceId: wsId,
				createdById: userId,
				status: "COMPLETED",
				phase: "COMPLETED",
				mapping: FULL_MAPPING,
			},
		});

		await prisma.reportVariantCost.createMany({
			data: [
				{
					reportId: mainReportId,
					workspaceId: wsId,
					variantId: v1Id,
					salesPriceCents: 5000,
					cogs: 1200,
					prepAndLabel: 100,
					channelInbound: 50,
					shippingCost: 200,
					inboundWarehouse: 25,
					otherCosts: 10,
				},
				{
					reportId: mainReportId,
					workspaceId: wsId,
					variantId: v2Id,
					salesPriceCents: 3000,
					cogs: 0,
					prepAndLabel: 0,
					channelInbound: 0,
					shippingCost: 0,
					inboundWarehouse: 0,
					otherCosts: 0,
				},
				{
					reportId: mainReportId,
					workspaceId: wsId,
					variantId: v3DeletedId,
					salesPriceCents: 4000,
					cogs: 500,
					prepAndLabel: 0,
					channelInbound: 0,
					shippingCost: 0,
					inboundWarehouse: 0,
					otherCosts: 0,
				},
				{
					reportId: secondaryReportId,
					workspaceId: wsId,
					variantId: v1Id,
					salesPriceCents: 5000,
					cogs: 1200,
					prepAndLabel: 0,
					channelInbound: 0,
					shippingCost: 0,
					inboundWarehouse: 0,
					otherCosts: 0,
				},
			],
		});

		await prisma.reportOrderLine.create({
			data: {
				reportId: mainReportId,
				workspaceId: wsId,
				salesChannel: "WALMART",
				orderId: "C-ORD-1",
				orderDate: new Date("2026-05-05T00:00:00.000Z"),
				status: "Shipped",
				statusKey: "shipped",
				productName: "Alpha 100% Lamp",
				productNameKey: "alpha 100% lamp",
				sku: "SKU-A1",
				skuKey: "sku-a1",
				variantId: v1Id,
				quantity: 4,
				priceCents: 5000,
				discountCents: 0,
				incentiveCents: 0,
			},
		});

		await prisma.reportOrderLine.create({
			data: {
				reportId: mainReportId,
				workspaceId: wsId,
				salesChannel: "WALMART",
				orderId: "C-ORD-2",
				orderDate: new Date("2026-05-06T00:00:00.000Z"),
				status: "Cancelled",
				statusKey: "cancelled",
				productName: "Alpha 100% Lamp",
				productNameKey: "alpha 100% lamp",
				sku: "SKU-A1",
				skuKey: "sku-a1",
				variantId: v1Id,
				quantity: 1,
				priceCents: 5000,
				discountCents: 0,
				incentiveCents: 0,
			},
		});

		const line2 = await prisma.reportOrderLine.create({
			data: {
				reportId: mainReportId,
				workspaceId: wsId,
				salesChannel: "WALMART",
				orderId: "C-ORD-3",
				orderDate: new Date("2026-05-07T00:00:00.000Z"),
				status: "Shipped",
				statusKey: "shipped",
				productName: "Alpha 100% Lamp",
				productNameKey: "alpha 100% lamp",
				sku: "SKU-B2",
				skuKey: "sku-b2",
				variantId: v2Id,
				quantity: 2,
				priceCents: 3000,
				discountCents: 0,
				incentiveCents: 0,
			},
		});
		v2Line1Id = line2.id;

		await prisma.reportOrderLine.create({
			data: {
				reportId: mainReportId,
				workspaceId: wsId,
				salesChannel: "WALMART",
				orderId: "C-ORD-4",
				orderDate: new Date("2026-05-08T00:00:00.000Z"),
				status: "Shipped",
				statusKey: "shipped",
				productName: "Beta Desk",
				productNameKey: "beta desk",
				sku: "SKU-C3",
				skuKey: "sku-c3",
				variantId: v3DeletedId,
				quantity: 5,
				priceCents: 4000,
				discountCents: 0,
				incentiveCents: 0,
			},
		});
	});

	afterAll(async () => {
		await prisma.workspace.deleteMany({
			where: { id: { in: [wsId, otherWsId] } },
		});
		await prisma.user.deleteMany({
			where: { id: { in: [userId, secondMemberId, outsiderId] } },
		});
	});

	it("returns empty list and zeroed summary for a report with no cost rows", async () => {
		const list = await listReportCosts(prisma, {
			userId,
			workspaceId: wsId,
			reportId: emptyReportId,
			query: {
				page: 1,
				pageSize: 20,
				missingOnly: false,
				sortBy: "productName",
				sortDir: "asc",
			},
		});
		expect(list).toEqual({ items: [], page: 1, pageSize: 20, total: 0 });

		const sum = await getReportCostsSummary(prisma, {
			userId,
			workspaceId: wsId,
			reportId: emptyReportId,
		});
		expect(sum).toEqual({
			totalVariants: 0,
			missingCogsVariants: 0,
			totalCostCents: 0,
		});
	});

	it("paginates stably and sorts by productName, sku, and units in both directions", async () => {
		const p1 = await listReportCosts(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			query: {
				page: 1,
				pageSize: 2,
				missingOnly: false,
				sortBy: "sku",
				sortDir: "asc",
			},
		});
		expect(p1.total).toBe(3);
		expect(p1.items.map((x) => x.sku)).toEqual(["SKU-A1", "SKU-B2"]);

		const p2 = await listReportCosts(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			query: {
				page: 2,
				pageSize: 2,
				missingOnly: false,
				sortBy: "sku",
				sortDir: "asc",
			},
		});
		expect(p2.items.map((x) => x.sku)).toEqual(["SKU-C3"]);

		const prodDesc = await listReportCosts(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			query: {
				page: 1,
				pageSize: 10,
				missingOnly: false,
				sortBy: "productName",
				sortDir: "desc",
			},
		});
		expect(prodDesc.items[0]?.sku).toBe("SKU-C3");

		const unitsDesc = await listReportCosts(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			query: {
				page: 1,
				pageSize: 10,
				missingOnly: false,
				sortBy: "units",
				sortDir: "desc",
			},
		});
		expect(unitsDesc.items.map((x) => [x.sku, x.units])).toEqual([
			["SKU-C3", 5],
			["SKU-A1", 3],
			["SKU-B2", 2],
		]);

		const unitsAsc = await listReportCosts(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			query: {
				page: 1,
				pageSize: 10,
				missingOnly: false,
				sortBy: "units",
				sortDir: "asc",
			},
		});
		expect(unitsAsc.items.map((x) => [x.sku, x.units])).toEqual([
			["SKU-B2", 2],
			["SKU-A1", 3],
			["SKU-C3", 5],
		]);
	});

	it("searches productName, variantName, and sku case-insensitively with literal % and _", async () => {
		const byProduct = await request(testApp).get(
			`/api/workspaces/${wsId}/reports/${mainReportId}/costs?search=${encodeURIComponent("100%")}`,
		);
		expect(byProduct.status).toBe(200);
		expect(byProduct.body.data.total).toBe(2);

		const byVariant = await request(testApp).get(
			`/api/workspaces/${wsId}/reports/${mainReportId}/costs?search=${encodeURIComponent("_White")}`,
		);
		expect(byVariant.status).toBe(200);
		expect(
			byVariant.body.data.items.map((x: { sku: string }) => x.sku),
		).toEqual(["SKU-A1"]);

		const bySku = await request(testApp).get(
			`/api/workspaces/${wsId}/reports/${mainReportId}/costs?search=sku-c3`,
		);
		expect(bySku.status).toBe(200);
		expect(bySku.body.data.items.map((x: { sku: string }) => x.sku)).toEqual([
			"SKU-C3",
		]);
	});

	it("filters missingOnly to variants with snapshot cogs = 0", async () => {
		const missingOnly = await request(testApp).get(
			`/api/workspaces/${wsId}/reports/${mainReportId}/costs?missingOnly=true`,
		);
		expect(missingOnly.status).toBe(200);
		expect(
			missingOnly.body.data.items.map((x: { sku: string }) => x.sku),
		).toEqual(["SKU-B2"]);
	});

	it("computes signed units for cancelled lines and includes soft-deleted products/variants", async () => {
		const res = await listReportCosts(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			query: {
				page: 1,
				pageSize: 10,
				missingOnly: false,
				sortBy: "sku",
				sortDir: "asc",
			},
		});
		const a1 = res.items.find((x) => x.sku === "SKU-A1");
		const c3 = res.items.find((x) => x.sku === "SKU-C3");
		expect(a1?.units).toBe(3); // 4 shipped - 1 cancelled
		expect(c3?.productName).toBe("Beta Desk");
		expect(c3?.variantName).toBe("SoftDeleted Variant");
	});

	it("computes sellerFeeCents and unitTotalCostCents via calculateReportVariantUnitCost for AMAZON, SHOPIFY, and WALMART", async () => {
		for (const channel of ["AMAZON", "SHOPIFY", "WALMART"] as const) {
			const r = await createReport(prisma, {
				userId,
				workspaceId: wsId,
				input: {
					name: `Channel ${channel}`,
					salesChannel: channel,
					dateFrom: "2026-06-01",
					dateTo: "2026-06-30",
				},
			});
			await prisma.reportVariantCost.create({
				data: {
					reportId: r.id,
					workspaceId: wsId,
					variantId: v1Id,
					salesPriceCents: 5000,
					cogs: 1000,
					prepAndLabel: 100,
					channelInbound: 50,
					shippingCost: 200,
					inboundWarehouse: 25,
					otherCosts: 10,
				},
			});
			await prisma.reportOrderLine.create({
				data: {
					reportId: r.id,
					workspaceId: wsId,
					salesChannel: channel,
					orderId: `CH-${channel}-1`,
					orderDate: new Date("2026-06-10T00:00:00.000Z"),
					status: "Shipped",
					statusKey: "shipped",
					productName: "Alpha 100% Lamp",
					productNameKey: "alpha 100% lamp",
					sku: "SKU-A1",
					skuKey: "sku-a1",
					variantId: v1Id,
					quantity: 2,
					priceCents: 4000,
					discountCents: 0,
					incentiveCents: 0,
				},
			});

			const res = await listReportCosts(prisma, {
				userId,
				workspaceId: wsId,
				reportId: r.id,
				query: {
					page: 1,
					pageSize: 10,
					missingOnly: false,
					sortBy: "productName",
					sortDir: "asc",
				},
			});
			const expected = calculateReportVariantUnitCost({
				channel,
				salesPriceCents: 5000,
				costs: {
					cogs: 1000,
					prepAndLabel: 100,
					channelInbound: 50,
					shippingCost: 200,
					inboundWarehouse: 25,
					otherCosts: 10,
				},
			});
			expect(res.items[0]?.sellerFeeCents).toBe(expected.sellerFee);
			expect(res.items[0]?.unitTotalCostCents).toBe(expected.totalCost);
		}
	});

	it("returns costs summary matching the sum over all pages", async () => {
		const costsList = await listReportCosts(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			query: {
				page: 1,
				pageSize: 100,
				missingOnly: false,
				sortBy: "productName",
				sortDir: "asc",
			},
		});
		const summary = await getReportCostsSummary(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
		});
		const sumFromPages = costsList.items.reduce(
			(acc, item) => acc + item.units * item.unitTotalCostCents,
			0,
		);
		expect(summary.totalVariants).toBe(3);
		expect(summary.missingCogsVariants).toBe(1);
		expect(summary.totalCostCents).toBe(sumFromPages);
	});

	it("returns costs summary totalCostCents matching the sum of Step 2 lineCostCents over all lines (including cancelled)", async () => {
		const summary = await getReportCostsSummary(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
		});
		const orders = await listReportOrders(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			query: { page: 1, pageSize: 100, sortBy: "orderDate", sortDir: "asc" },
		});
		const sumFromOrders = orders.items.reduce(
			(acc, line) => acc + line.lineCostCents,
			0,
		);
		expect(orders.items.some((l) => l.lineCostCents < 0)).toBe(true);
		expect(summary.totalCostCents).toBe(sumFromOrders);
	});

	it("rejects negative, over-cap, decimal, empty body, and unknown fields on PATCH with 400", async () => {
		for (const badBody of [
			{},
			{ cogs: -1 },
			{ cogs: MAX_MONEY_CENTS + 1 },
			{ cogs: 12.5 },
			{ cogs: 100, unknownField: 5 },
		]) {
			const badRes = await request(testApp)
				.patch(`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v2Id}`)
				.send(badBody);
			expect(badRes.status).toBe(400);
		}
	});

	it("patches single and multiple cost fields, accepts 0, and leaves catalog variant and other reports unchanged", async () => {
		const patchRes = await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v2Id}`)
			.send({ cogs: 750, shippingCost: 125 });
		expect(patchRes.status).toBe(200);
		expect(patchRes.body.data.cogs).toBe(750);
		expect(patchRes.body.data.shippingCost).toBe(125);
		expect(patchRes.body.data.cogsMissing).toBe(false);

		const catalogV2 = await prisma.variant.findUniqueOrThrow({
			where: { id: v2Id },
			select: { cogs: true },
		});
		expect(catalogV2.cogs).toBe(0);

		const secondaryV1 = await prisma.reportVariantCost.findUniqueOrThrow({
			where: {
				reportId_variantId: { reportId: secondaryReportId, variantId: v1Id },
			},
		});
		expect(secondaryV1.cogs).toBe(1200);

		const resetZero = await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v2Id}`)
			.send({ cogs: 0 });
		expect(resetZero.status).toBe(200);
		expect(resetZero.body.data.cogsMissing).toBe(true);
	});

	it("after PATCH, Step 2 orders list shows the updated cost and flips cogsMissing", async () => {
		const patchRes = await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v2Id}`)
			.send({ cogs: 850 });
		expect(patchRes.status).toBe(200);

		const ordersAfter = await listReportOrders(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			query: { page: 1, pageSize: 20, sortBy: "orderDate", sortDir: "asc" },
		});
		const v2Order = ordersAfter.items.find((x) => x.id === v2Line1Id);
		expect(v2Order?.cogsMissing).toBe(false);
		expect(v2Order?.unitTotalCostCents).toBe(
			patchRes.body.data.unitTotalCostCents,
		);

		await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v2Id}`)
			.send({ cogs: 0 });
	});

	it("applies two concurrent PATCHes on different fields of the same row without losing either", async () => {
		const [rA, rB] = await Promise.all([
			patchReportVariantCost(prisma, {
				userId,
				workspaceId: wsId,
				reportId: mainReportId,
				variantId: v1Id,
				input: { prepAndLabel: 333 },
			}),
			patchReportVariantCost(prisma, {
				userId,
				workspaceId: wsId,
				reportId: mainReportId,
				variantId: v1Id,
				input: { otherCosts: 444 },
			}),
		]);
		expect(rA.variantId).toBe(v1Id);
		expect(rB.variantId).toBe(v1Id);

		const finalRow = await prisma.reportVariantCost.findUniqueOrThrow({
			where: {
				reportId_variantId: { reportId: mainReportId, variantId: v1Id },
			},
		});
		expect(finalRow.prepAndLabel).toBe(333);
		expect(finalRow.otherCosts).toBe(444);
	});

	it("returns 409 on PATCH for DONE reports and non-COMPLETED imports", async () => {
		await prisma.report.update({
			where: { id: mainReportId },
			data: { status: "DONE" },
		});
		const donePatch = await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v1Id}`)
			.send({ cogs: 100 });
		expect(donePatch.status).toBe(409);

		await prisma.report.update({
			where: { id: mainReportId },
			data: { status: "DRAFT" },
		});
		await prisma.reportImport.update({
			where: { id: mainImportId },
			data: { status: "READY" },
		});
		const notCompletedPatch = await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v1Id}`)
			.send({ cogs: 100 });
		expect(notCompletedPatch.status).toBe(409);

		await prisma.reportImport.update({
			where: { id: mainImportId },
			data: { status: "COMPLETED" },
		});
	});

	it("returns 401 for unauthenticated requests on costs endpoints", async () => {
		const unauth = await request(app).get(
			`/api/workspaces/${wsId}/reports/${mainReportId}/costs`,
		);
		expect(unauth.status).toBe(401);
	});

	it("returns 404 for cross-workspace reports, cross-report variants, and hides/rejects variants after last line deleted", async () => {
		const crossWs = await request(testApp)
			.get(`/api/workspaces/${wsId}/reports/${mainReportId}/costs`)
			.set("x-test-user", outsiderId);
		expect(crossWs.status).toBe(404);

		const wrongReportPatch = await request(testApp)
			.patch(
				`/api/workspaces/${wsId}/reports/${secondaryReportId}/costs/${v2Id}`,
			)
			.send({ cogs: 100 });
		expect(wrongReportPatch.status).toBe(404);

		await deleteReportOrderLine(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			lineId: v2Line1Id,
		});
		const afterDeleteList = await listReportCosts(prisma, {
			userId,
			workspaceId: wsId,
			reportId: mainReportId,
			query: {
				page: 1,
				pageSize: 10,
				missingOnly: false,
				sortBy: "productName",
				sortDir: "asc",
			},
		});
		expect(afterDeleteList.items.some((x) => x.variantId === v2Id)).toBe(false);

		const afterDeletePatch = await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v2Id}`)
			.send({ cogs: 100 });
		expect(afterDeletePatch.status).toBe(404);
	});

	it("rate-limits PATCH per user (600 / 5 min) so one user exhausting it does not block another user", async () => {
		const rateUserA = `rate-a-${generateUuidV7()}`;
		const rateUserB = `rate-b-${generateUuidV7()}`;
		const batchSize = 50;
		for (let sent = 0; sent < 600; sent += batchSize) {
			const batch = await Promise.all(
				Array.from({ length: batchSize }, () =>
					request(testApp)
						.patch(
							`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v1Id}`,
						)
						.set("x-test-user", rateUserA)
						.send({}),
				),
			);
			for (const res of batch) {
				expect(res.status).not.toBe(429);
			}
		}

		const blocked = await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v1Id}`)
			.set("x-test-user", rateUserA)
			.send({});
		expect(blocked.status).toBe(429);

		const otherUserRes = await request(testApp)
			.patch(`/api/workspaces/${wsId}/reports/${mainReportId}/costs/${v1Id}`)
			.set("x-test-user", rateUserB)
			.send({});
		expect(otherUserRes.status).not.toBe(429);
	});

	it("query budget: patchReportVariantCost executes <= 2 DB queries (single CTE, no BEGIN/COMMIT)", async () => {
		const { result, dbQueries } = await measureDbQueries(() =>
			patchReportVariantCost(prisma, {
				userId,
				workspaceId: wsId,
				reportId: mainReportId,
				variantId: v1Id,
				input: { cogs: 1550 },
			}),
		);
		expect(result.cogs).toBe(1550);
		expect(dbQueries).toBeLessThanOrEqual(2);
	});
});

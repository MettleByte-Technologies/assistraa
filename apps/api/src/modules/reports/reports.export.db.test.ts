import http from "node:http";
import zlib from "node:zlib";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { prisma } from "../../lib/prisma";
import { generateUuidV7 } from "../../lib/uuid";
import { errorHandler } from "../../middlewares/error-handler";
import { streamReportCsvExport } from "./reports.export";
import {
	acquireCsvConcurrencySlot,
	createExportTicket,
	EXPORT_TICKET_TTL_MS,
	resetExportTicketsAndConcurrencyForTests,
} from "./reports.export-tickets";
import { reportsRoutes } from "./reports.routes";
import { completeReport, getReportSummary } from "./reports.summary";

function extractPdfText(pdfBuffer: Buffer): string {
	const raw = pdfBuffer.toString("latin1");
	const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
	const lines: string[] = [];

	let match: RegExpExecArray | null = streamRegex.exec(raw);
	while (match !== null) {
		const streamBytes = Buffer.from(match[1] ?? "", "latin1");
		let textContent = "";
		try {
			textContent = zlib.inflateSync(streamBytes).toString("latin1");
		} catch {
			textContent = streamBytes.toString("latin1");
		}

		// Skip binary image/font streams; only parse PDF content streams with text operators
		if (!textContent.includes("Tj") && !textContent.includes("TJ")) {
			match = streamRegex.exec(raw);
			continue;
		}

		// Match TJ arrays [...] TJ (hex <...> or literal (...), joined without spaces so kerning stays intact)
		const opRegex = /\[([^\]]*)\]\s*TJ/g;
		let op: RegExpExecArray | null = opRegex.exec(textContent);
		while (op !== null) {
			const tokenRegex = /<([0-9a-fA-F]+)>|\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
			let part = "";
			let tok: RegExpExecArray | null = tokenRegex.exec(op[1] ?? "");
			while (tok !== null) {
				if (tok[1] !== undefined && tok[1].length % 2 === 0) {
					part += Buffer.from(tok[1], "hex").toString("latin1");
				} else if (tok[2] !== undefined) {
					part += tok[2].replace(/\\([()\\])/g, "$1");
				}
				tok = tokenRegex.exec(op[1] ?? "");
			}
			if (part) lines.push(part);
			op = opRegex.exec(textContent);
		}

		match = streamRegex.exec(raw);
	}

	return lines.join(" ");
}

describe("reports export integration (R6)", () => {
	let userId: string;
	let outsiderId: string;
	let wsId: string;
	let otherWsId: string;
	let brandId: string;
	let categoryId: string;
	let variantTypeId: string;
	let productId: string;
	let variantId: string;
	let doneReportId: string;
	let draftReportId: string;

	let testApp: express.Express;

	beforeAll(async () => {
		userId = generateUuidV7();
		outsiderId = generateUuidV7();
		wsId = generateUuidV7();
		otherWsId = generateUuidV7();

		await prisma.user.createMany({
			data: [
				{
					id: userId,
					name: "Export User",
					email: `export-${userId}@test.local`,
					emailVerified: true,
				},
				{
					id: outsiderId,
					name: "Export Outsider",
					email: `export-out-${outsiderId}@test.local`,
					emailVerified: true,
				},
			],
		});

		await prisma.profile.createMany({
			data: [
				{
					userId,
					accountType: "INDIVIDUAL",
					firstName: "Export",
					lastName: "User",
					jobRole: "founder",
					industry: "ecommerce",
				},
				{
					userId: outsiderId,
					accountType: "INDIVIDUAL",
					firstName: "Export",
					lastName: "Outsider",
					jobRole: "founder",
					industry: "ecommerce",
				},
			],
		});

		await prisma.workspace.createMany({
			data: [
				{
					id: wsId,
					name: "Assistra Export WS",
					isPersonal: true,
					createdById: userId,
				},
				{
					id: otherWsId,
					name: "Outsider WS",
					isPersonal: true,
					createdById: outsiderId,
				},
			],
		});

		await prisma.workspaceMember.createMany({
			data: [
				{ workspaceId: wsId, userId, role: "SUPER_ADMIN" },
				{ workspaceId: otherWsId, userId: outsiderId, role: "SUPER_ADMIN" },
			],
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
				name: "ExportBrand",
				nameKey: "exportbrand",
				createdById: userId,
			},
		});
		await prisma.productCategory.create({
			data: {
				id: categoryId,
				workspaceId: wsId,
				name: "ExportCat",
				nameKey: "exportcat",
				createdById: userId,
			},
		});
		await prisma.variantType.create({
			data: {
				id: variantTypeId,
				workspaceId: wsId,
				name: "Default",
				nameKey: "default",
				createdById: userId,
			},
		});
		await prisma.product.create({
			data: {
				id: productId,
				workspaceId: wsId,
				name: "Widget",
				salesChannel: "AMAZON",
				fulfillment: "FBA",
				brandId,
				productCategoryId: categoryId,
				upc: "123456789012",
				createdById: userId,
			},
		});
		await prisma.variant.create({
			data: {
				id: variantId,
				workspaceId: wsId,
				productId,
				variantTypeId,
				name: "Standard",
				sku: "EXP-SKU-1",
				skuKey: "exp-sku-1",
				sellingPrice: 2000,
				shippingCharged: 0,
				cogs: 500,
				prepAndLabel: 100,
				channelInbound: 50,
				shippingCost: 200,
				inboundWarehouse: 25,
				otherCosts: 25,
				position: 0,
			},
		});

		doneReportId = generateUuidV7();
		draftReportId = generateUuidV7();

		await prisma.report.createMany({
			data: [
				{
					id: doneReportId,
					workspaceId: wsId,
					name: "=Q4 Export Report",
					salesChannel: "AMAZON",
					dateFrom: new Date("2026-10-01T00:00:00.000Z"),
					dateTo: new Date("2026-10-09T00:00:00.000Z"),
					status: "DRAFT",
					canadaProfitsCents: 200,
					reimbursementsInputCents: 300,
					createdById: userId,
				},
				{
					id: draftReportId,
					workspaceId: wsId,
					name: "Draft Report",
					salesChannel: "AMAZON",
					dateFrom: new Date("2026-10-01T00:00:00.000Z"),
					dateTo: new Date("2026-10-09T00:00:00.000Z"),
					status: "DRAFT",
					createdById: userId,
				},
			],
		});

		const impId = generateUuidV7();
		await prisma.reportImport.create({
			data: {
				id: impId,
				reportId: doneReportId,
				workspaceId: wsId,
				createdById: userId,
				status: "COMPLETED",
				phase: "COMPLETED",
				mapping: {},
				totalRows: 3,
				importedRows: 3,
			},
		});

		await prisma.reportVariantCost.create({
			data: {
				id: generateUuidV7(),
				reportId: doneReportId,
				workspaceId: wsId,
				variantId,
				salesPriceCents: 2000,
				cogs: 500,
				prepAndLabel: 100,
				channelInbound: 50,
				shippingCost: 200,
				inboundWarehouse: 25,
				otherCosts: 25,
			},
		});

		// 3 lines across 2 distinct orderIds:
		// Line 1: ORD-100, Shipped, qty 2, price 2000, discount 100 -> sales 3900
		// Line 2: ORD-100, Shipped, qty 1, price 2000, discount 0   -> sales 2000 (same orderId!)
		// Line 3: ORD-200, Canceled, qty 1, price 2000, discount 0  -> sales -2000
		// Net units = 2 + 1 - 1 = 2
		// Amazon 15% of 2000 = 300 sellerFee/unit; other unit costs = 900; total unit cost = 1200
		// Total sales = 3900 + 2000 - 2000 = 3900; Total cost = 2 * 1200 = 2400
		await prisma.reportOrderLine.createMany({
			data: [
				{
					id: generateUuidV7(),
					reportId: doneReportId,
					workspaceId: wsId,
					salesChannel: "AMAZON",
					importId: impId,
					orderId: "=ORD-100",
					orderDate: new Date("2026-10-01T00:00:00.000Z"),
					status: "Shipped",
					statusKey: "shipped",
					productName: "=Widget",
					productNameKey: "=widget",
					sku: "EXP-SKU-1",
					skuKey: "exp-sku-1",
					variantId,
					quantity: 2,
					priceCents: 2000,
					discountCents: 100,
					incentiveCents: 0,
				},
				{
					id: generateUuidV7(),
					reportId: doneReportId,
					workspaceId: wsId,
					salesChannel: "AMAZON",
					importId: impId,
					orderId: "=ORD-100",
					orderDate: new Date("2026-10-02T00:00:00.000Z"),
					status: "Shipped",
					statusKey: "shipped",
					productName: "Widget",
					productNameKey: "widget",
					sku: "EXP-SKU-1",
					skuKey: "exp-sku-1",
					variantId,
					quantity: 1,
					priceCents: 2000,
					discountCents: 0,
					incentiveCents: 0,
				},
				{
					id: generateUuidV7(),
					reportId: doneReportId,
					workspaceId: wsId,
					salesChannel: "AMAZON",
					importId: impId,
					orderId: "ORD-200",
					orderDate: new Date("2026-10-03T00:00:00.000Z"),
					status: "Canceled",
					statusKey: "canceled",
					productName: "Widget",
					productNameKey: "widget",
					sku: "EXP-SKU-1",
					skuKey: "exp-sku-1",
					variantId,
					quantity: 1,
					priceCents: 2000,
					discountCents: 0,
					incentiveCents: 0,
				},
			],
		});

		await prisma.reportFixedExpense.create({
			data: {
				id: generateUuidV7(),
				reportId: doneReportId,
				workspaceId: wsId,
				name: "=Storage Fee",
				amountCents: 500,
			},
		});

		await completeReport(prisma, {
			userId,
			workspaceId: wsId,
			reportId: doneReportId,
		});

		testApp = express();
		testApp.use((_req, res, next) => {
			res.locals.authUser = { id: userId };
			next();
		});
		testApp.use("/api/workspaces/:workspaceId/reports", reportsRoutes);
		testApp.use(errorHandler);
	});

	afterEach(() => {
		resetExportTicketsAndConcurrencyForTests();
	});

	afterAll(async () => {
		await prisma.report.deleteMany({ where: { workspaceId: wsId } });
		await prisma.variant.deleteMany({ where: { id: variantId } });
		await prisma.product.deleteMany({ where: { id: productId } });
		await prisma.brand.deleteMany({ where: { id: brandId } });
		await prisma.productCategory.deleteMany({ where: { id: categoryId } });
		await prisma.variantType.deleteMany({ where: { id: variantTypeId } });
		await prisma.workspaceMember.deleteMany({
			where: { workspaceId: { in: [wsId, otherWsId] } },
		});
		await prisma.workspace.deleteMany({
			where: { id: { in: [wsId, otherWsId] } },
		});
		await prisma.profile.deleteMany({
			where: { userId: { in: [userId, outsiderId] } },
		});
		await prisma.user.deleteMany({
			where: { id: { in: [userId, outsiderId] } },
		});
	});

	it("returns 401 for unauthenticated ticket requests and invalid/tampered/reused/expired download tokens", async () => {
		const unauth = await request(app).post(
			`/api/workspaces/${wsId}/reports/${doneReportId}/export/csv/ticket`,
		);
		expect(unauth.status).toBe(401);

		const badToken = await request(app).get(
			"/api/exports/download/invalid-token",
		);
		expect(badToken.status).toBe(401);

		// Ticket creation + reuse
		const ticketRes = await request(testApp).post(
			`/api/workspaces/${wsId}/reports/${doneReportId}/export/pdf/ticket`,
		);
		expect(ticketRes.status).toBe(200);
		const url = new URL(ticketRes.body.data.url as string);

		const firstDownload = await request(app).get(url.pathname);
		expect(firstDownload.status).toBe(200);

		const reuseDownload = await request(app).get(url.pathname);
		expect(reuseDownload.status).toBe(401);

		// Tampered token
		const { token } = createExportTicket({
			userId,
			workspaceId: wsId,
			reportId: doneReportId,
			format: "csv",
		});
		const tampered = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;
		const tamperedRes = await request(app).get(
			`/api/exports/download/${encodeURIComponent(tampered)}`,
		);
		expect(tamperedRes.status).toBe(401);

		// Expired token
		const { token: expiredToken } = createExportTicket(
			{
				userId,
				workspaceId: wsId,
				reportId: doneReportId,
				format: "csv",
			},
			Date.now() - EXPORT_TICKET_TTL_MS - 5000,
		);
		const expiredRes = await request(app).get(
			`/api/exports/download/${encodeURIComponent(expiredToken)}`,
		);
		expect(expiredRes.status).toBe(401);
	});

	it("returns 409 for Draft reports and 404 for another workspace", async () => {
		const draftCsv = await request(testApp).post(
			`/api/workspaces/${wsId}/reports/${draftReportId}/export/csv/ticket`,
		);
		expect(draftCsv.status).toBe(409);

		const draftPdf = await request(testApp).post(
			`/api/workspaces/${wsId}/reports/${draftReportId}/export/pdf/ticket`,
		);
		expect(draftPdf.status).toBe(409);

		const otherWsRes = await request(testApp).post(
			`/api/workspaces/${otherWsId}/reports/${doneReportId}/export/csv/ticket`,
		);
		expect(otherWsRes.status).toBe(404);
	});

	it("streams exact CSV with BOM, CRLF, formula neutralization on text only, distinct order count, and negative cancelled line", async () => {
		const ticketRes = await request(testApp).post(
			`/api/workspaces/${wsId}/reports/${doneReportId}/export/csv/ticket`,
		);
		expect(ticketRes.status).toBe(200);
		const downloadPath = new URL(ticketRes.body.data.url as string).pathname;

		const res = await request(app).get(downloadPath);
		expect(res.status).toBe(200);
		expect(res.headers["content-type"]).toContain("text/csv");
		expect(res.headers["cache-control"]).toBe("no-store");
		expect(res.headers["x-content-type-options"]).toBe("nosniff");
		expect(res.headers["content-disposition"]).toContain("attachment;");

		const text = res.text;
		expect(text.startsWith("\uFEFF")).toBe(true);
		expect(text).toContain("\r\n");

		const lines = text
			.slice(1)
			.split("\r\n")
			.filter((l) => l.length > 0);
		// Verify Summary Section
		expect(lines[0]).toBe("Report Summary");
		expect(lines[1]).toBe("Report Name,'=Q4 Export Report");
		expect(lines[2]).toBe("Platform,Amazon");
		expect(lines[3]).toBe("Start Date,2026-10-01");
		expect(lines[4]).toBe("End Date,2026-10-09");
		expect(lines[5]).toBe("Status,DONE");
		expect(lines[6]).toBe("Order Count,2");
		expect(lines[7]).toBe("Total Sales,39.00");
		expect(lines[8]).toBe("Canada Profits,2.00");
		expect(lines[9]).toBe("Reimbursements,5.00");
		expect(lines[10]).toBe("Total Income,44.00");
		expect(lines[11]).toBe("Seller Fees,6.00");
		expect(lines[12]).toBe("COGS,10.00");
		expect(lines[13]).toBe("Prep & Label,2.00");
		expect(lines[14]).toBe("Channel Inbound,1.00");
		expect(lines[15]).toBe("Shipping Cost,4.00");
		expect(lines[16]).toBe("Inbound Warehouse,0.50");
		expect(lines[17]).toBe("Other Costs,0.50");
		expect(lines[18]).toBe("Total Cost,24.00");
		expect(lines[19]).toBe("Fixed Expense: =Storage Fee,5.00");
		expect(lines[20]).toBe("Fixed Expenses,5.00");
		expect(lines[21]).toBe("Operating Expense,29.00");
		expect(lines[22]).toBe("Net Profits,15.00");
		expect(lines[23]).toBe("% Net Profits,51.72");

		expect(lines[24]).toBe("All Orders Data");
		expect(lines[25]).toContain("Order ID,Order Date,Status,Product Name");

		// Line 1 (=ORD-100, =Widget neutralized, positive numbers)
		expect(lines[26]).toBe(
			"'=ORD-100,2026-10-01,Shipped,'=Widget,Standard,EXP-SKU-1,2,20.00,1.00,0.00,39.00,6.00,10.00,2.00,1.00,4.00,0.50,0.50,24.00,15.00,62.50",
		);
		// Line 3 (ORD-200, Canceled -> negative numbers STAY numeric, no apostrophe, Gross Profit % empty)
		expect(lines[28]).toBe(
			"ORD-200,2026-10-03,Canceled,Widget,Standard,EXP-SKU-1,1,20.00,0.00,0.00,-20.00,-3.00,-5.00,-1.00,-0.50,-2.00,-0.25,-0.25,-12.00,-8.00,",
		);
	});

	it("exports PDF matching GET summary with no order line text", async () => {
		const summary = await getReportSummary(prisma, {
			userId,
			workspaceId: wsId,
			reportId: doneReportId,
		});
		expect(summary.totals.netProfit).toBe(1500);

		const ticketRes = await request(testApp).post(
			`/api/workspaces/${wsId}/reports/${doneReportId}/export/pdf/ticket`,
		);
		const downloadPath = new URL(ticketRes.body.data.url as string).pathname;
		const pdfRes = await request(app)
			.get(downloadPath)
			.buffer(true)
			.parse((res, cb) => {
				const chunks: Buffer[] = [];
				res.on("data", (c: Buffer) => chunks.push(c));
				res.on("end", () => cb(null, Buffer.concat(chunks)));
			});

		expect(pdfRes.status).toBe(200);
		expect(pdfRes.headers["content-type"]).toBe("application/pdf");
		const extracted = extractPdfText(pdfRes.body as Buffer);

		expect(extracted).toContain("Profit & Loss Statement");
		expect(extracted).toContain("Total Sales");
		expect(extracted).toContain("$39.00");
		expect(extracted).toContain("Total Income");
		expect(extracted).toContain("$44.00");
		expect(extracted).toContain("Total Cost");
		expect(extracted).toContain("$24.00");
		expect(extracted).toContain("Operating Expense");
		expect(extracted).toContain("$29.00");
		expect(extracted).toContain("Net Profits");
		expect(extracted).toContain("$15.00");
		expect(extracted).toContain("51.72%");
		// No order line text appears in PDF
		expect(extracted).not.toContain("EXP-SKU-1");
		expect(extracted).not.toContain("ORD-200");
	});

	it("enforces 429 concurrency limit and releases slots on completion and client abort", async () => {
		const slot1 = acquireCsvConcurrencySlot(userId);
		const slot2 = acquireCsvConcurrencySlot(userId);

		const res429 = await request(testApp).post(
			`/api/workspaces/${wsId}/reports/${doneReportId}/export/csv/ticket`,
		);
		expect(res429.status).toBe(429);

		slot1();
		slot2();

		// Now test client disconnect releasing the concurrency slot
		const abortServer = http.createServer(app);
		await new Promise<void>((resolve) => abortServer.listen(0, resolve));
		const addr = abortServer.address();
		const port = typeof addr === "object" && addr ? addr.port : 0;

		try {
			const { token } = createExportTicket({
				userId,
				workspaceId: wsId,
				reportId: doneReportId,
				format: "csv",
			});

			await new Promise<void>((resolve) => {
				const req = http.get(
					`http://127.0.0.1:${port}/api/exports/download/${encodeURIComponent(token)}`,
					(res) => {
						res.once("data", () => {
							req.destroy();
							resolve();
						});
					},
				);
				req.on("error", () => resolve());
			});

			// Allow close event cleanup on server
			await new Promise((r) => setTimeout(r, 50));

			// Slot must be released: we can still acquire 2 slots
			const s1 = acquireCsvConcurrencySlot(userId);
			const s2 = acquireCsvConcurrencySlot(userId);
			s1();
			s2();
		} finally {
			await new Promise<void>((resolve) => abortServer.close(() => resolve()));
		}
	});

	it("destroys response on forced line-count mismatch and keeps snapshot when report is deleted mid-export", async () => {
		// 1. Forced count mismatch destroys response
		const mismatchApp = express();
		mismatchApp.get("/mismatch", (req, res) => {
			void streamReportCsvExport(
				prisma,
				req,
				res,
				{ userId, workspaceId: wsId, reportId: doneReportId },
				{ forceExpectedLineCountMismatch: true },
			);
		});
		const mismatchServer = http.createServer(mismatchApp);
		await new Promise<void>((resolve) => mismatchServer.listen(0, resolve));
		const mPort = (mismatchServer.address() as { port: number }).port;

		try {
			const failed = await new Promise<boolean>((resolve) => {
				const req = http.get(`http://127.0.0.1:${mPort}/mismatch`, (res) => {
					res.on("error", () => resolve(true));
					res.on("aborted", () => resolve(true));
					res.on("end", () => resolve(!res.complete));
				});
				req.on("error", () => resolve(true));
			});
			expect(failed).toBe(true);
		} finally {
			await new Promise<void>((resolve) =>
				mismatchServer.close(() => resolve()),
			);
		}

		// 2. Report deleted mid-export still produces consistent snapshot
		const tempReportId = generateUuidV7();
		await prisma.report.create({
			data: {
				id: tempReportId,
				workspaceId: wsId,
				name: "Snapshot Report",
				salesChannel: "AMAZON",
				dateFrom: new Date("2026-10-01T00:00:00.000Z"),
				dateTo: new Date("2026-10-09T00:00:00.000Z"),
				status: "DONE",
				totalSalesCents: 2000n,
				reimbursementsCents: 0n,
				totalIncomeCents: 2000n,
				operatingExpenseCents: 1200n,
				fixedExpensesCents: 0n,
				totalCostCents: 1200n,
				netProfitCents: 800n,
				netProfitPercentHundredths: 6667n,
				doneAt: new Date(),
				createdById: userId,
			},
		});
		await prisma.reportVariantCost.create({
			data: {
				id: generateUuidV7(),
				reportId: tempReportId,
				workspaceId: wsId,
				variantId,
				salesPriceCents: 2000,
				cogs: 500,
				prepAndLabel: 100,
				channelInbound: 50,
				shippingCost: 200,
				inboundWarehouse: 25,
				otherCosts: 25,
			},
		});
		await prisma.reportOrderLine.create({
			data: {
				id: generateUuidV7(),
				reportId: tempReportId,
				workspaceId: wsId,
				salesChannel: "AMAZON",
				orderId: "SNAP-1",
				orderDate: new Date("2026-10-01T00:00:00.000Z"),
				status: "Shipped",
				statusKey: "shipped",
				productName: "Widget",
				productNameKey: "widget",
				sku: "EXP-SKU-1",
				skuKey: "exp-sku-1",
				variantId,
				quantity: 1,
				priceCents: 2000,
				discountCents: 0,
				incentiveCents: 0,
			},
		});

		const snapApp = express();
		snapApp.get("/snap", (req, res, next) => {
			void streamReportCsvExport(
				prisma,
				req,
				res,
				{ userId, workspaceId: wsId, reportId: tempReportId },
				{
					afterSummary: async () => {
						// Delete report outside the REPEATABLE READ transaction mid-export
						await prisma.report.delete({ where: { id: tempReportId } });
					},
				},
			).catch(next);
		});

		const snapRes = await request(snapApp).get("/snap");
		expect(snapRes.status).toBe(200);
		expect(snapRes.text).toContain("SNAP-1,2026-10-01,Shipped");
	});
});

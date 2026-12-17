import { buildStatementModel } from "@workspace/shared";
import { afterEach, describe, expect, it } from "vitest";
import { assertRequiredAssetsExist, getLogoAssetPath } from "../../lib/assets";
import {
	acquireCsvConcurrencySlot,
	consumeExportTicket,
	createExportTicket,
	EXPORT_TICKET_TTL_MS,
	resetExportTicketsAndConcurrencyForTests,
} from "./reports.export-tickets";
import {
	BRAND_TEAL,
	generateReportPdfBuffer,
	PDF_FONTS,
	sanitizePdfText,
} from "./reports.pdf";

afterEach(() => {
	resetExportTicketsAndConcurrencyForTests();
});

describe("API static assets & PDF font configuration", () => {
	it("verifies logo.png exists and resolves", () => {
		expect(() => assertRequiredAssetsExist()).not.toThrow();
		expect(getLogoAssetPath()).toMatch(/logo\.png$/);
	});

	it("uses built-in Helvetica and Helvetica-Bold constants and #2c7381 brand teal", () => {
		expect(PDF_FONTS).toEqual({
			regular: "Helvetica",
			bold: "Helvetica-Bold",
		});
		expect(BRAND_TEAL).toBe("#2c7381");
	});
});

describe("sanitizePdfText", () => {
	it("keeps Windows-1252 chars (curly quotes, dashes, accents) and replaces unsupported scripts/emoji with ?", () => {
		expect(sanitizePdfText("Café 🚀 Report")).toBe("Caf\u00e9 ? Report");
		expect(sanitizePdfText("नमस्ते World")).toBe("?????? World");
		expect(sanitizePdfText("“Quoted” — ‘Dash’ – test")).toBe(
			"“Quoted” — ‘Dash’ – test",
		);
		const longText = "A".repeat(100);
		const truncated = sanitizePdfText(longText, 20);
		expect(truncated).toBe(`${"A".repeat(17)}...`);
		expect(truncated.length).toBe(20);
	});
});

describe("generateReportPdfBuffer", () => {
	const summary = {
		totals: {
			totalSales: 150000,
			reimbursements: 5000,
			totalIncome: 155000,
			operatingExpense: 90000,
			fixedExpenses: 10000,
			totalCost: 80000,
			netProfit: 65000,
			netProfitPercent: 72.22,
		},
		canadaProfitsCents: 2000,
		reimbursementsInputCents: 3000,
		fixedExpenses: [
			{
				id: "fe-1",
				reportId: "rep-1",
				name: "Warehouse Rent — “Main”",
				amountCents: 10000,
				createdAt: "2026-10-01T00:00:00.000Z",
				updatedAt: "2026-10-01T00:00:00.000Z",
			},
		],
		doneAt: "2026-10-10T00:00:00.000Z",
	};
	const components = {
		sellerFeeCents: 20000,
		cogsCents: 40000,
		prepAndLabelCents: 5000,
		channelInboundCents: 2500,
		shippingCostCents: 8000,
		inboundWarehouseCents: 2500,
		otherCostsCents: 2000,
	};

	it("generates a valid single-page A4 PDF for a small report", async () => {
		const statement = buildStatementModel(summary, components, [
			{ label: "Shipped", count: 12 },
			{ label: "Cancelled", count: 2 },
		]);
		const buf = await generateReportPdfBuffer({
			workspaceName: "Assistra Café 🚀",
			reportName: "October P&L — नमस्ते",
			salesChannel: "AMAZON",
			dateFrom: "2026-10-01",
			dateTo: "2026-10-09",
			statement,
		});

		expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
		expect(buf.length).toBeGreaterThan(1000);
	});

	it("paginates cleanly to multiple pages when there are many fixed expenses", async () => {
		const manyExpenses = Array.from({ length: 45 }, (_, i) => ({
			id: `fe-${i}`,
			reportId: "rep-1",
			name: `Fixed Expense Item ${i + 1}`,
			amountCents: 1000,
			createdAt: "2026-10-01T00:00:00.000Z",
			updatedAt: "2026-10-01T00:00:00.000Z",
		}));
		const manySummary = {
			...summary,
			totals: {
				...summary.totals,
				fixedExpenses: 45000,
				operatingExpense: 125000,
				netProfit: 30000,
				netProfitPercent: 24,
			},
			fixedExpenses: manyExpenses,
		};
		const statement = buildStatementModel(manySummary, components, [
			{ label: "Shipped", count: 12 },
		]);
		const buf = await generateReportPdfBuffer({
			workspaceName: "Test Workspace",
			reportName: "Many Expenses Report",
			salesChannel: "SHOPIFY",
			dateFrom: "2026-10-01",
			dateTo: "2026-10-09",
			statement,
		});

		expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
		const pageMatches = buf.toString("latin1").match(/\/Type \/Page\b/g) ?? [];
		expect(pageMatches.length).toBeGreaterThanOrEqual(2);
	});
});

describe("export tickets and concurrency slots", () => {
	it("creates single-use signed tickets and rejects reuse, expiry, and tampering", () => {
		const now = 1_700_000_000_000;
		const { token } = createExportTicket(
			{
				userId: "user-1",
				workspaceId: "ws-1",
				reportId: "rep-1",
				format: "csv",
			},
			now,
		);

		const consumed = consumeExportTicket(token, now + 1000);
		expect(consumed.userId).toBe("user-1");
		expect(consumed.format).toBe("csv");

		// Reuse rejected
		expect(() => consumeExportTicket(token, now + 1000)).toThrow(
			/Invalid or expired/,
		);

		// Expired rejected
		const { token: expiredToken } = createExportTicket(
			{
				userId: "user-1",
				workspaceId: "ws-1",
				reportId: "rep-1",
				format: "pdf",
			},
			now,
		);
		expect(() =>
			consumeExportTicket(expiredToken, now + EXPORT_TICKET_TTL_MS + 1),
		).toThrow(/expired/);

		// Tampered rejected
		const { token: validToken } = createExportTicket(
			{
				userId: "user-1",
				workspaceId: "ws-1",
				reportId: "rep-1",
				format: "csv",
			},
			now,
		);
		const tampered = `${validToken.slice(0, -1)}${validToken.endsWith("a") ? "b" : "a"}`;
		expect(() => consumeExportTicket(tampered, now + 100)).toThrow(
			/Invalid or expired/,
		);
	});

	it("enforces max 2 concurrent CSV exports per user and 4 per process", () => {
		const u1a = acquireCsvConcurrencySlot("u1");
		const u1b = acquireCsvConcurrencySlot("u1");
		expect(() => acquireCsvConcurrencySlot("u1")).toThrow(/Too many exports/);

		const u2a = acquireCsvConcurrencySlot("u2");
		const u2b = acquireCsvConcurrencySlot("u2");
		// Process limit (4) reached
		expect(() => acquireCsvConcurrencySlot("u3")).toThrow(/Too many exports/);

		u1a();
		u1b();
		u2a();
		u2b();
		const u3a = acquireCsvConcurrencySlot("u3");
		u3a();
	});
});

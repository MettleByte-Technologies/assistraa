import { describe, expect, it } from "vitest";
import { MAX_MONEY_CENTS } from "../ecommerce/ecommerce.schema";
import {
	assertStatementConsistency,
	buildAttachmentContentDisposition,
	buildStatementModel,
	buildStatusBadges,
	calculateExportOrderLine,
	centsToDecimalString,
	escapeCsvField,
	formatCsvTextField,
	formatPercentTwoDecimals,
	formatUsd,
	neutralizeFormula,
	StatementConsistencyError,
	sanitizeFileName,
} from "./reports.export";
import type { ReportSummaryDto } from "./reports.schema";

describe("reports export money formatters", () => {
	it("formats centsToDecimalString edge cases without floats", () => {
		expect(centsToDecimalString(0)).toBe("0.00");
		expect(centsToDecimalString(5)).toBe("0.05");
		expect(centsToDecimalString(100)).toBe("1.00");
		expect(centsToDecimalString(-5)).toBe("-0.05");
		expect(centsToDecimalString(123456)).toBe("1234.56");
		expect(centsToDecimalString(-5154)).toBe("-51.54");
		expect(centsToDecimalString(MAX_MONEY_CENTS)).toBe("1000000.00");
		expect(centsToDecimalString(-MAX_MONEY_CENTS)).toBe("-1000000.00");
		expect(() => centsToDecimalString(1.5)).toThrow(RangeError);
	});

	it("formats formatUsd with thousands separators and minus sign", () => {
		expect(formatUsd(0)).toBe("$0.00");
		expect(formatUsd(5)).toBe("$0.05");
		expect(formatUsd(-5)).toBe("-$0.05");
		expect(formatUsd(123456)).toBe("$1,234.56");
		expect(formatUsd(-123456)).toBe("-$1,234.56");
		expect(formatUsd(MAX_MONEY_CENTS)).toBe("$1,000,000.00");
	});

	it("formats percent to two decimals or empty string when null", () => {
		expect(formatPercentTwoDecimals(null)).toBe("");
		expect(formatPercentTwoDecimals(0)).toBe("0.00");
		expect(formatPercentTwoDecimals(12.5)).toBe("12.50");
		expect(formatPercentTwoDecimals(-5.5)).toBe("-5.50");
	});
});

describe("CSV escaping and formula neutralization", () => {
	it("escapes RFC 4180 special characters only when needed", () => {
		expect(escapeCsvField("plain")).toBe("plain");
		expect(escapeCsvField("a,b")).toBe('"a,b"');
		expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
		expect(escapeCsvField("line1\nline2")).toBe('"line1\nline2"');
		expect(escapeCsvField("line1\rline2")).toBe('"line1\rline2"');
	});

	it("neutralizes each dangerous start character on text fields", () => {
		expect(neutralizeFormula("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
		expect(neutralizeFormula("+1234")).toBe("'+1234");
		expect(neutralizeFormula("-CMD")).toBe("'-CMD");
		expect(neutralizeFormula("@SUM(1,1)")).toBe("'@SUM(1,1)");
		expect(neutralizeFormula("\tcmd")).toBe("'\tcmd");
		expect(neutralizeFormula("\rcmd")).toBe("'\rcmd");
		expect(neutralizeFormula("Normal Product = 1")).toBe("Normal Product = 1");
		expect(formatCsvTextField('=1+1,"test"')).toBe('"\'=1+1,""test"""');
	});

	it("never neutralizes numeric values such as -51.54", () => {
		const numericCell = centsToDecimalString(-5154);
		expect(numericCell).toBe("-51.54");
		expect(escapeCsvField(numericCell)).toBe("-51.54");
	});
});

describe("sanitizeFileName and Content-Disposition", () => {
	it("sanitizes path traversal, quotes, emoji, accents, long names, and empty inputs", () => {
		expect(sanitizeFileName("../../etc/passwd")).toBe("etcpasswd");
		expect(sanitizeFileName("a/b\\c\"d'e")).toBe("abcde");
		expect(sanitizeFileName("Q4 🚀 Café Report")).toBe("Q4 Cafe Report");
		expect(sanitizeFileName("   \x00\x1f\x7f   ")).toBe("report");
		expect(sanitizeFileName("...")).toBe("report");
		expect(sanitizeFileName("")).toBe("report");

		const veryLong = "A".repeat(120);
		const sanitizedLong = sanitizeFileName(veryLong);
		expect(sanitizedLong.length).toBe(80);
		expect(sanitizedLong).toBe("A".repeat(80));
	});

	it("builds Content-Disposition with ASCII filename and RFC 5987 UTF-8 filename*", () => {
		const header = buildAttachmentContentDisposition("Café 🚀 Report!", "csv");
		expect(header).toContain('filename="Cafe Report!.csv"');
		expect(header).toContain(
			"filename*=UTF-8''Caf%C3%A9%20%F0%9F%9A%80%20Report%21.csv",
		);
	});
});

describe("calculateExportOrderLine", () => {
	it("computes hand-computed line sales, components, and gross profit", () => {
		// Amazon: $25.00 price * 2 qty - $3.00 discount = $47.00 (4700 cents)
		// Snapshot salesPrice = $25.00 -> 15% sellerFee = 375 cents/unit
		// Unit costs: cogs 800, prep 100, channelInbound 50, shipping 200, inboundWarehouse 25, other 25 => 1200 + 375 = 1575/unit
		// Line costs (*2): sellerFee 750, cogs 1600, prep 200, channelInbound 100, shipping 400, inboundWarehouse 50, other 50 => totalCost 3150
		// grossProfit = 4700 - 3150 = 1550
		// grossProfitPercent = 1550 / 3150 * 100 = 49.2063... -> 49.21
		const result = calculateExportOrderLine({
			status: "Shipped",
			salesChannel: "AMAZON",
			priceCents: 2500,
			quantity: 2,
			discountCents: 300,
			incentiveCents: 100, // ignored for AMAZON
			snapshotSalesPriceCents: 2500,
			costs: {
				cogs: 800,
				prepAndLabel: 100,
				channelInbound: 50,
				shippingCost: 200,
				inboundWarehouse: 25,
				otherCosts: 25,
			},
		});

		expect(result).toEqual({
			sign: 1,
			totalSalesCents: 4700,
			sellerFeeCents: 750,
			cogsCents: 1600,
			prepAndLabelCents: 200,
			channelInboundCents: 100,
			shippingCostCents: 400,
			inboundWarehouseCents: 50,
			otherCostsCents: 50,
			totalCostCents: 3150,
			grossProfitCents: 1550,
			grossProfitPercent: 49.21,
		});
	});

	it("negates sales and all cost components for cancelled lines and returns null percent", () => {
		const result = calculateExportOrderLine({
			status: "Canceled",
			salesChannel: "SHOPIFY",
			priceCents: 2000,
			quantity: 1,
			discountCents: 0,
			incentiveCents: 0,
			snapshotSalesPriceCents: 2000,
			costs: {
				cogs: 500,
				prepAndLabel: 0,
				channelInbound: 0,
				shippingCost: 100,
				inboundWarehouse: 0,
				otherCosts: 0,
			},
		});

		// Shopify 4% of 2000 = 80 sellerFee
		expect(result.sign).toBe(-1);
		expect(result.totalSalesCents).toBe(-2000);
		expect(result.sellerFeeCents).toBe(-80);
		expect(result.cogsCents).toBe(-500);
		expect(result.shippingCostCents).toBe(-100);
		expect(result.totalCostCents).toBe(-680);
		expect(result.grossProfitCents).toBe(-1320);
		expect(result.grossProfitPercent).toBeNull();
	});

	it("rounds half away from zero at exactly .5 hundredths and handles negative profit", () => {
		// totalCost = 2000 (cogs 2000, snapshot 0 -> sellerFee 0)
		// grossProfit = 2001 - 2000 = 1 => 1 / 2000 * 100 = 0.05%
		// For exact .005 (half a hundredth): totalCost = 20000, grossProfit = 1 => 1/20000 * 100 = 0.005% -> rounds half away from zero to 0.01%
		const posHalf = calculateExportOrderLine({
			status: "Shipped",
			salesChannel: "SHOPIFY",
			priceCents: 20001,
			quantity: 1,
			discountCents: 0,
			incentiveCents: 0,
			snapshotSalesPriceCents: 0,
			costs: {
				cogs: 20000,
				prepAndLabel: 0,
				channelInbound: 0,
				shippingCost: 0,
				inboundWarehouse: 0,
				otherCosts: 0,
			},
		});
		expect(posHalf.grossProfitCents).toBe(1);
		expect(posHalf.grossProfitPercent).toBe(0.01);

		// Negative half: grossProfit = -1, totalCost = 20000 => -0.005% -> -0.01%
		const negHalf = calculateExportOrderLine({
			status: "Shipped",
			salesChannel: "SHOPIFY",
			priceCents: 19999,
			quantity: 1,
			discountCents: 0,
			incentiveCents: 0,
			snapshotSalesPriceCents: 0,
			costs: {
				cogs: 20000,
				prepAndLabel: 0,
				channelInbound: 0,
				shippingCost: 0,
				inboundWarehouse: 0,
				otherCosts: 0,
			},
		});
		expect(negHalf.grossProfitCents).toBe(-1);
		expect(negHalf.grossProfitPercent).toBe(-0.01);
	});

	it("returns null grossProfitPercent when totalCost is 0", () => {
		const zeroCost = calculateExportOrderLine({
			status: "Shipped",
			salesChannel: "AMAZON",
			priceCents: 1000,
			quantity: 1,
			discountCents: 0,
			incentiveCents: 0,
			snapshotSalesPriceCents: 0,
			costs: {
				cogs: 0,
				prepAndLabel: 0,
				channelInbound: 0,
				shippingCost: 0,
				inboundWarehouse: 0,
				otherCosts: 0,
			},
		});
		expect(zeroCost.totalCostCents).toBe(0);
		expect(zeroCost.grossProfitPercent).toBeNull();
	});
});

describe("buildStatementModel and consistency check", () => {
	const baseSummary: ReportSummaryDto = {
		totals: {
			totalSales: 10000,
			reimbursements: 500,
			totalIncome: 10500,
			operatingExpense: 7000,
			fixedExpenses: 1000,
			totalCost: 6000,
			netProfit: 3500,
			netProfitPercent: 50,
		},
		canadaProfitsCents: 200,
		reimbursementsInputCents: 300,
		fixedExpenses: [
			{
				id: "fe-1",
				reportId: "rep-1",
				name: "Storage",
				amountCents: 1000,
				createdAt: "2026-10-01T00:00:00.000Z",
				updatedAt: "2026-10-01T00:00:00.000Z",
			},
		],
		doneAt: "2026-10-10T00:00:00.000Z",
	};

	const baseComponents = {
		sellerFeeCents: 1500,
		cogsCents: 3000,
		prepAndLabelCents: 500,
		channelInboundCents: 200,
		shippingCostCents: 500,
		inboundWarehouseCents: 100,
		otherCostsCents: 200,
	};

	it("builds typed statement model when consistent", () => {
		const model = buildStatementModel(baseSummary, baseComponents, [
			{ label: "Shipped", count: 10 },
		]);

		expect(model.income).toEqual({
			totalSalesCents: 10000,
			canadaProfitsCents: 200,
			reimbursementsCents: 500,
			totalIncomeCents: 10500,
		});
		expect(model.costs.totalCostCents).toBe(6000);
		expect(model.fixedExpenses.items).toEqual([
			{ label: "Storage", amountCents: 1000 },
		]);
		expect(model.summary).toEqual({
			operatingExpenseCents: 7000,
			netProfitCents: 3500,
			netProfitPercent: 50,
		});
	});

	it("throws StatementConsistencyError on any mismatch", () => {
		expect(() =>
			assertStatementConsistency(baseSummary, {
				...baseComponents,
				cogsCents: 2999,
			}),
		).toThrow(StatementConsistencyError);

		expect(() =>
			assertStatementConsistency(
				{
					...baseSummary,
					totals: { ...baseSummary.totals, totalIncome: 9999 },
				},
				baseComponents,
			),
		).toThrow(StatementConsistencyError);

		expect(() =>
			assertStatementConsistency(
				{
					...baseSummary,
					totals: { ...baseSummary.totals, operatingExpense: 9999 },
				},
				baseComponents,
			),
		).toThrow(StatementConsistencyError);

		expect(() =>
			assertStatementConsistency(
				{
					...baseSummary,
					totals: { ...baseSummary.totals, netProfit: 9999 },
				},
				baseComponents,
			),
		).toThrow(StatementConsistencyError);
	});
});

describe("buildStatusBadges", () => {
	it("merges Cancelled and Canceled, keeps top 6, and groups the rest into Other", () => {
		const badges = buildStatusBadges([
			{ status: "Shipped", orderCount: 50 },
			{ status: "Canceled", orderCount: 4 },
			{ status: "Cancelled", orderCount: 6 },
			{ status: "Pending", orderCount: 20 },
			{ status: "Delivered", orderCount: 15 },
			{ status: "Returned", orderCount: 8 },
			{ status: "Processing", orderCount: 7 },
			{ status: "Hold", orderCount: 3 },
			{ status: "Backorder", orderCount: 2 },
		]);

		expect(badges).toEqual([
			{ label: "Shipped", count: 50 },
			{ label: "Pending", count: 20 },
			{ label: "Delivered", count: 15 },
			{ label: "Cancelled", count: 10 },
			{ label: "Returned", count: 8 },
			{ label: "Processing", count: 7 },
			{ label: "Other", count: 5 },
		]);
	});
});

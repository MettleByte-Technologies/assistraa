import { describe, expect, it } from "vitest";
import { SALES_CHANNELS } from "../ecommerce/ecommerce.enums";
import { calculateVariantCosts } from "../ecommerce/ecommerce.margin";
import { parseCostInput } from "../ecommerce/ecommerce.money";
import { MAX_MONEY_CENTS } from "../ecommerce/ecommerce.schema";
import {
	calculateLineTotals,
	calculateReportTotals,
	calculateReportVariantUnitCost,
	isCancelledStatus,
	lineSign,
} from "./reports.calc";
import {
	applyCostSaveError,
	applyCostSaveSuccess,
	changeCostFieldDraft,
	createCostRowState,
	enqueueCostSave,
	hasRowFailedSave,
	hasRowPendingSave,
	retryCostSave,
	revertCostFieldDraft,
} from "./reports.cost-queue";
import {
	REPORT_IMPORT_LIMITS,
	REPORT_STATUSES,
	reportStatusSchema,
} from "./reports.enums";
import {
	patchReportVariantCostSchema,
	REPORT_MAX_FIXED_EXPENSES,
	REPORT_MAX_LINE_QUANTITY,
	reportCostsQuerySchema,
	reportFixedExpenseInputSchema,
	reportLineQuantitySchema,
	reportListQuerySchema,
	reportOrdersQuerySchema,
	reportSummaryInputSchema,
} from "./reports.schema";

describe("reports constants and schemas", () => {
	it("defines REPORT_STATUSES and REPORT_IMPORT_LIMITS", () => {
		expect(REPORT_STATUSES).toEqual(["DRAFT", "DONE"]);
		expect(reportStatusSchema.parse("DRAFT")).toBe("DRAFT");
		expect(reportStatusSchema.parse("DONE")).toBe("DONE");
		expect(reportStatusSchema.safeParse("PENDING").success).toBe(false);
		expect(REPORT_IMPORT_LIMITS).toEqual({
			maxFileBytes: 52_428_800,
			maxRows: 200_000,
		});
	});

	it("validates line quantity between 1 and 100,000 integer", () => {
		expect(reportLineQuantitySchema.safeParse(1).success).toBe(true);
		expect(
			reportLineQuantitySchema.safeParse(REPORT_MAX_LINE_QUANTITY).success,
		).toBe(true);
		expect(reportLineQuantitySchema.safeParse(0).success).toBe(false);
		expect(reportLineQuantitySchema.safeParse(-1).success).toBe(false);
		expect(reportLineQuantitySchema.safeParse(1.5).success).toBe(false);
		expect(
			reportLineQuantitySchema.safeParse(REPORT_MAX_LINE_QUANTITY + 1).success,
		).toBe(false);
	});

	it("validates fixed expense and summary input schemas with defaults and caps", () => {
		expect(
			reportFixedExpenseInputSchema.parse({ name: "  Rent  ", amount: 50000 }),
		).toEqual({ name: "Rent", amount: 50000 });
		expect(
			reportFixedExpenseInputSchema.safeParse({ name: "", amount: 100 })
				.success,
		).toBe(false);
		expect(
			reportFixedExpenseInputSchema.safeParse({
				name: "x".repeat(101),
				amount: 100,
			}).success,
		).toBe(false);
		expect(
			reportFixedExpenseInputSchema.safeParse({
				name: "Cap",
				amount: MAX_MONEY_CENTS + 1,
			}).success,
		).toBe(false);

		expect(reportSummaryInputSchema.parse({})).toEqual({
			canadaProfits: 0,
			reimbursementsInput: 0,
			fixedExpenses: [],
		});

		const maxExpenses = Array.from(
			{ length: REPORT_MAX_FIXED_EXPENSES },
			(_, i) => ({ name: `Exp ${i}`, amount: 100 }),
		);
		expect(
			reportSummaryInputSchema.safeParse({ fixedExpenses: maxExpenses })
				.success,
		).toBe(true);
		expect(
			reportSummaryInputSchema.safeParse({
				fixedExpenses: [...maxExpenses, { name: "Extra", amount: 100 }],
			}).success,
		).toBe(false);
	});
});

describe("status and line sign", () => {
	it("recognizes both cancelled spellings with padding and mixed case", () => {
		expect(isCancelledStatus("cancelled")).toBe(true);
		expect(isCancelledStatus("canceled")).toBe(true);
		expect(isCancelledStatus("  CaNcElLeD  ")).toBe(true);
		expect(isCancelledStatus("\tCANCELED\n")).toBe(true);
		expect(lineSign("  Cancelled ")).toBe(-1);
		expect(lineSign("canceled")).toBe(-1);

		expect(isCancelledStatus("Pending")).toBe(false);
		expect(isCancelledStatus("Shipped")).toBe(false);
		expect(isCancelledStatus("")).toBe(false);
		expect(lineSign("Pending")).toBe(1);
		expect(lineSign("Shipped")).toBe(1);
	});
});

describe("calculateReportVariantUnitCost", () => {
	it("rounds seller fee half-up at exact .5 cents", () => {
		// AMAZON 15%: 10 * 15 / 100 = 1.5 -> 2; 30 * 15 / 100 = 4.5 -> 5
		const ten = calculateReportVariantUnitCost({
			channel: "AMAZON",
			salesPriceCents: 10,
			costs: {
				cogs: 0,
				prepAndLabel: 0,
				channelInbound: 0,
				shippingCost: 0,
				inboundWarehouse: 0,
				otherCosts: 0,
			},
		});
		expect(ten).toEqual({ sellerFee: 2, totalCost: 2 });

		const thirty = calculateReportVariantUnitCost({
			channel: "AMAZON",
			salesPriceCents: 30,
			costs: {
				cogs: 100,
				prepAndLabel: 10,
				channelInbound: 5,
				shippingCost: 20,
				inboundWarehouse: 15,
				otherCosts: 50,
			},
		});
		expect(thirty).toEqual({ sellerFee: 5, totalCost: 205 });
	});

	it("matches calculateVariantCosts sellerFee and totalCosts for identical inputs", () => {
		const costs = {
			cogs: 1250,
			prepAndLabel: 120,
			channelInbound: 80,
			shippingCost: 450,
			inboundWarehouse: 60,
			otherCosts: 40,
		};

		for (const channel of SALES_CHANNELS) {
			const variant = calculateVariantCosts({
				channel,
				sellingPrice: 7500,
				shippingCharged: 426,
				...costs,
			});
			const reportUnit = calculateReportVariantUnitCost({
				channel,
				salesPriceCents: 7500 + 426,
				costs,
			});
			expect(reportUnit.sellerFee).toBe(variant.sellerFee);
			expect(reportUnit.totalCost).toBe(variant.totalCosts);
		}
	});
});

describe("calculateLineTotals", () => {
	it("computes selling price with Walmart-only incentive and signed total sales", () => {
		// Non-Walmart: incentive ignored -> (7926 * 3) - 1068 = 22710 cents
		const amazon = calculateLineTotals({
			status: "Shipped",
			salesChannel: "AMAZON",
			priceCents: 7926,
			quantity: 3,
			discountCents: 1068,
			incentiveCents: 408,
			unitTotalCostCents: 3500,
		});
		expect(amazon).toEqual({ sales: 22710, cost: 10500 });

		// Walmart: sellingPrice = 7926 + 408 = 8334 -> (8334 * 3) - 1068 = 23934 cents
		const walmart = calculateLineTotals({
			status: "Pending",
			salesChannel: "WALMART",
			priceCents: 7926,
			quantity: 3,
			discountCents: 1068,
			incentiveCents: 408,
			unitTotalCostCents: 3500,
		});
		expect(walmart).toEqual({ sales: 23934, cost: 10500 });

		const cancelled = calculateLineTotals({
			status: "Cancelled",
			salesChannel: "WALMART",
			priceCents: 7926,
			quantity: 3,
			discountCents: 1068,
			incentiveCents: 408,
			unitTotalCostCents: 3500,
		});
		expect(cancelled).toEqual({ sales: -23934, cost: -10500 });
	});
});

describe("calculateReportTotals", () => {
	it("computes reimbursements, totalIncome, operatingExpense, netProfit, and netProfitPercent", () => {
		const res = calculateReportTotals({
			totalSales: 100_000,
			totalCost: 60_000,
			canadaProfits: 2_500,
			reimbursementsInput: 1_500,
			fixedExpenses: 20_000,
		});
		// reimbursements = 4000, totalIncome = 104000, operatingExpense = 80000, netProfit = 24000, netProfitPercent = 30
		expect(res).toEqual({
			reimbursements: 4_000,
			totalIncome: 104_000,
			operatingExpense: 80_000,
			netProfit: 24_000,
			netProfitPercent: 30,
		});
	});

	it("returns null netProfitPercent when operatingExpense is 0 or negative", () => {
		const zero = calculateReportTotals({
			totalSales: 5_000,
			totalCost: 0,
			canadaProfits: 0,
			reimbursementsInput: 0,
			fixedExpenses: 0,
		});
		expect(zero).toEqual({
			reimbursements: 0,
			totalIncome: 5_000,
			operatingExpense: 0,
			netProfit: 5_000,
			netProfitPercent: null,
		});

		const negative = calculateReportTotals({
			totalSales: -10_000,
			totalCost: -5_000,
			canadaProfits: 0,
			reimbursementsInput: 0,
			fixedExpenses: 1_000,
		});
		expect(negative).toEqual({
			reimbursements: 0,
			totalIncome: -10_000,
			operatingExpense: -4_000,
			netProfit: -6_000,
			netProfitPercent: null,
		});
	});

	it("handles negative netProfit and rounds half away from zero", () => {
		const res = calculateReportTotals({
			totalSales: 10_000,
			totalCost: 15_000,
			canadaProfits: 0,
			reimbursementsInput: 0,
			fixedExpenses: 5_000,
		});
		// netProfit = -10000, operatingExpense = 20000 -> -50%
		expect(res.netProfit).toBe(-10_000);
		expect(res.netProfitPercent).toBe(-50);

		const rounded = calculateReportTotals({
			totalSales: 1_000,
			totalCost: 1_003,
			canadaProfits: 0,
			reimbursementsInput: 0,
			fixedExpenses: 0,
		});
		// -3 / 1003 * 100 = -0.29910... -> -0.3
		expect(rounded.netProfit).toBe(-3);
		expect(rounded.netProfitPercent).toBe(-0.3);
	});

	it("handles 200,000 lines at MAX_MONEY_CENTS without precision loss", () => {
		let totalSalesBig = 0n;
		let totalCostBig = 0n;
		for (let i = 0; i < REPORT_IMPORT_LIMITS.maxRows; i++) {
			const line = calculateLineTotals({
				status: "Shipped",
				priceCents: MAX_MONEY_CENTS,
				quantity: 1,
				discountCents: 0,
				incentiveCents: 0,
				unitTotalCostCents: MAX_MONEY_CENTS,
			});
			totalSalesBig += BigInt(line.sales);
			totalCostBig += BigInt(line.cost);
		}
		expect(totalSalesBig).toBe(20_000_000_000_000n);
		expect(totalCostBig).toBe(20_000_000_000_000n);

		const totals = calculateReportTotals({
			totalSales: Number(totalSalesBig),
			totalCost: Number(totalCostBig),
			canadaProfits: MAX_MONEY_CENTS,
			reimbursementsInput: MAX_MONEY_CENTS,
			fixedExpenses: MAX_MONEY_CENTS,
		});
		expect(totals.reimbursements).toBe(200_000_000);
		expect(totals.totalIncome).toBe(20_000_200_000_000);
		expect(totals.operatingExpense).toBe(20_000_100_000_000);
		expect(totals.netProfit).toBe(100_000_000);
	});

	it("throws RangeError when results exceed safe integer range", () => {
		expect(() =>
			calculateLineTotals({
				status: "Shipped",
				priceCents: Number.MAX_SAFE_INTEGER,
				quantity: 2,
				discountCents: 0,
				incentiveCents: 0,
				unitTotalCostCents: 0,
			}),
		).toThrow(RangeError);

		expect(() =>
			calculateReportTotals({
				totalSales: Number.MAX_SAFE_INTEGER,
				totalCost: 0,
				canadaProfits: 1,
				reimbursementsInput: 0,
				fixedExpenses: 0,
			}),
		).toThrow(RangeError);
	});
});

describe("reportListQuerySchema", () => {
	it("applies defaults and accepts empty strings for optional fields", () => {
		const parsed = reportListQuerySchema.parse({
			search: "",
			salesChannel: "",
			rangeFrom: "",
			rangeTo: "",
		});
		expect(parsed).toEqual({
			page: 1,
			pageSize: 20,
			search: undefined,
			salesChannel: undefined,
			rangeFrom: undefined,
			rangeTo: undefined,
			sortBy: "createdAt",
			sortDir: "desc",
		});
	});

	it("accepts valid filters and sorting", () => {
		const parsed = reportListQuerySchema.parse({
			page: "2",
			pageSize: "50",
			search: "  Q1 March  ",
			salesChannel: "AMAZON",
			rangeFrom: "2026-03-01",
			rangeTo: "2026-03-31",
			sortBy: "name",
			sortDir: "asc",
		});
		expect(parsed).toEqual({
			page: 2,
			pageSize: 50,
			search: "Q1 March",
			salesChannel: "AMAZON",
			rangeFrom: "2026-03-01",
			rangeTo: "2026-03-31",
			sortBy: "name",
			sortDir: "asc",
		});
	});

	it("rejects partial date ranges, reversed ranges, and impossible dates", () => {
		expect(
			reportListQuerySchema.safeParse({ rangeFrom: "2026-03-01" }).success,
		).toBe(false);
		expect(
			reportListQuerySchema.safeParse({ rangeTo: "2026-03-31" }).success,
		).toBe(false);
		expect(
			reportListQuerySchema.safeParse({
				rangeFrom: "2026-04-01",
				rangeTo: "2026-03-31",
			}).success,
		).toBe(false);
		expect(
			reportListQuerySchema.safeParse({
				rangeFrom: "2026-02-29",
				rangeTo: "2026-03-01",
			}).success,
		).toBe(false);
	});

	it("rejects invalid sortBy, invalid channel, and overly long search", () => {
		expect(reportListQuerySchema.safeParse({ sortBy: "status" }).success).toBe(
			false,
		);
		expect(
			reportListQuerySchema.safeParse({ salesChannel: "EBAY" }).success,
		).toBe(false);
		expect(
			reportListQuerySchema.safeParse({ search: "x".repeat(101) }).success,
		).toBe(false);
	});
});

describe("reportOrdersQuerySchema", () => {
	it("applies defaults and normalizes status array/single values", () => {
		expect(
			reportOrdersQuerySchema.parse({
				search: "",
				status: "",
				orderDateFrom: "",
				orderDateTo: "",
			}),
		).toEqual({
			page: 1,
			pageSize: 20,
			search: undefined,
			status: undefined,
			orderDateFrom: undefined,
			orderDateTo: undefined,
			sortBy: "orderDate",
			sortDir: "desc",
		});

		expect(
			reportOrdersQuerySchema.parse({
				status: [" Shipped ", "CANCELLED"],
				sortBy: "status",
				sortDir: "asc",
			}).status,
		).toEqual(["shipped", "cancelled"]);
	});

	it("rejects partial or reversed date bounds and invalid sort fields", () => {
		expect(
			reportOrdersQuerySchema.safeParse({ orderDateFrom: "2026-03-01" })
				.success,
		).toBe(false);
		expect(
			reportOrdersQuerySchema.safeParse({
				orderDateFrom: "2026-03-10",
				orderDateTo: "2026-03-01",
			}).success,
		).toBe(false);
		expect(
			reportOrdersQuerySchema.safeParse({ sortBy: "lineSalesCents" }).success,
		).toBe(false);
	});
});

describe("parseCostInput & Step 3 cost schemas", () => {
	it("parses valid cost strings including blank, trimmed, decimals, and 3-digit comma groups", () => {
		expect(parseCostInput("")).toBe(0);
		expect(parseCostInput("   ")).toBe(0);
		expect(parseCostInput("1,234.50")).toBe(123450);
		expect(parseCostInput("12,345")).toBe(1234500);
		expect(parseCostInput("1234.5")).toBe(123450);
		expect(parseCostInput(" 12 ")).toBe(1200);
		expect(parseCostInput("0.00")).toBe(0);
		expect(parseCostInput((MAX_MONEY_CENTS / 100).toFixed(2))).toBe(
			MAX_MONEY_CENTS,
		);
	});

	it("rejects invalid commas, leading/trailing dots, exponents, currency symbols, negatives, and over-cap values", () => {
		for (const bad of [
			"1,5",
			"12,34",
			".5",
			"5.",
			"1,23,456",
			"1e3",
			"-1",
			"$12.00",
			"12.345",
			"abc",
		]) {
			expect(() => parseCostInput(bad)).toThrow();
		}
		expect(() =>
			parseCostInput(((MAX_MONEY_CENTS + 1) / 100).toFixed(2)),
		).toThrow(RangeError);
	});

	it("validates reportCostsQuerySchema and patchReportVariantCostSchema", () => {
		expect(reportCostsQuerySchema.parse({})).toEqual({
			page: 1,
			pageSize: 20,
			search: undefined,
			missingOnly: false,
			sortBy: "productName",
			sortDir: "asc",
		});
		expect(
			reportCostsQuerySchema.parse({
				missingOnly: "true",
				sortBy: "units",
				sortDir: "desc",
			}),
		).toMatchObject({
			missingOnly: true,
			sortBy: "units",
			sortDir: "desc",
		});

		expect(patchReportVariantCostSchema.safeParse({}).success).toBe(false);
		expect(
			patchReportVariantCostSchema.safeParse({ cogs: 100, extra: 1 }).success,
		).toBe(false);
		expect(patchReportVariantCostSchema.safeParse({ cogs: -1 }).success).toBe(
			false,
		);
		expect(patchReportVariantCostSchema.safeParse({ cogs: 1.5 }).success).toBe(
			false,
		);
		expect(
			patchReportVariantCostSchema.safeParse({
				cogs: MAX_MONEY_CENTS + 1,
			}).success,
		).toBe(false);
		expect(
			patchReportVariantCostSchema.safeParse({ cogs: 0, otherCosts: 250 })
				.success,
		).toBe(true);
	});
});

describe("per-row cost save queue", () => {
	const baseDto = {
		variantId: "01950000-0000-7000-8000-000000000001",
		productName: "Desk Lamp",
		variantName: "White",
		sku: "SKU-001",
		units: 10,
		salesPriceCents: 5000,
		cogs: 1000,
		prepAndLabel: 100,
		channelInbound: 50,
		shippingCost: 200,
		inboundWarehouse: 25,
		otherCosts: 0,
		sellerFeeCents: 750,
		unitTotalCostCents: 2125,
		cogsMissing: false,
	};

	it("handles the same field edited twice quickly without reverting to the first save", () => {
		let state = createCostRowState(baseDto);
		state = changeCostFieldDraft(state, "cogs", "12.50");
		const first = enqueueCostSave(state, "cogs", 1250);
		state = first.nextState;

		state = changeCostFieldDraft(state, "cogs", "15.00");
		const second = enqueueCostSave(state, "cogs", 1500);
		state = second.nextState;
		expect(hasRowPendingSave(state)).toBe(true);

		// First response arrives after the second save was already queued
		state = applyCostSaveSuccess(state, first.request, {
			...baseDto,
			cogs: 1250,
			unitTotalCostCents: 2375,
		});
		expect(state.drafts.cogs).toBe("15.00");
		expect(state.saved.cogs).toBe(1000);
		expect(state.unitTotalCostCents).toBe(2125);
		expect(hasRowPendingSave(state)).toBe(true);

		// Second response arrives
		state = applyCostSaveSuccess(state, second.request, {
			...baseDto,
			cogs: 1500,
			unitTotalCostCents: 2625,
		});
		expect(state.drafts.cogs).toBe("15.00");
		expect(state.saved.cogs).toBe(1500);
		expect(state.unitTotalCostCents).toBe(2625);
		expect(hasRowPendingSave(state)).toBe(false);
	});

	it("handles two fields of one row edited quickly with out-of-order responses", () => {
		let state = createCostRowState(baseDto);
		state = changeCostFieldDraft(state, "cogs", "12.00");
		const first = enqueueCostSave(state, "cogs", 1200);
		state = first.nextState;

		state = changeCostFieldDraft(state, "shippingCost", "3.00");
		const second = enqueueCostSave(state, "shippingCost", 300);
		state = second.nextState;

		// Newer request finishes first
		state = applyCostSaveSuccess(state, second.request, {
			...baseDto,
			cogs: 1200,
			shippingCost: 300,
			unitTotalCostCents: 2425,
		});
		expect(state.saved.shippingCost).toBe(300);
		expect(state.unitTotalCostCents).toBe(2425);

		// Older request finishes second: updates cogs saved value, keeps newer totals
		state = applyCostSaveSuccess(state, first.request, {
			...baseDto,
			cogs: 1200,
			unitTotalCostCents: 2325,
		});
		expect(state.saved.cogs).toBe(1200);
		expect(state.saved.shippingCost).toBe(300);
		expect(state.unitTotalCostCents).toBe(2425);
	});

	it("preserves a failed save when another field on the same row is edited", () => {
		let state = createCostRowState(baseDto);
		state = changeCostFieldDraft(state, "cogs", "14.00");
		const failedReq = enqueueCostSave(state, "cogs", 1400);
		state = failedReq.nextState;

		state = applyCostSaveError(state, failedReq.request, "Network error");
		expect(hasRowFailedSave(state)).toBe(true);
		expect(state.saveErrors.cogs).toBe("Network error");

		// Editing another field keeps the failed cogs state intact
		state = changeCostFieldDraft(state, "otherCosts", "2.00");
		const otherReq = enqueueCostSave(state, "otherCosts", 200);
		state = otherReq.nextState;
		state = applyCostSaveSuccess(state, otherReq.request, {
			...baseDto,
			otherCosts: 200,
			unitTotalCostCents: 2325,
		});

		expect(state.saved.otherCosts).toBe(200);
		expect(hasRowFailedSave(state)).toBe(true);
		expect(state.saveErrors.cogs).toBe("Network error");
	});

	it("retries a failed save and clears the error state on success", () => {
		let state = createCostRowState(baseDto);
		state = changeCostFieldDraft(state, "cogs", "16.00");
		const first = enqueueCostSave(state, "cogs", 1600);
		state = first.nextState;
		state = applyCostSaveError(state, first.request, "Server unavailable");
		expect(hasRowFailedSave(state)).toBe(true);

		const retried = retryCostSave(state);
		expect(retried).not.toBeNull();
		if (!retried) return;
		expect(retried.request.payload).toEqual({ cogs: 1600 });
		state = retried.nextState;
		expect(hasRowFailedSave(state)).toBe(false);
		expect(hasRowPendingSave(state)).toBe(true);

		state = applyCostSaveSuccess(state, retried.request, {
			...baseDto,
			cogs: 1600,
			unitTotalCostCents: 2725,
		});
		expect(state.saved.cogs).toBe(1600);
		expect(state.drafts.cogs).toBe("16.00");
		expect(hasRowFailedSave(state)).toBe(false);
		expect(hasRowPendingSave(state)).toBe(false);
	});

	it("ignores a success response arriving after a newer typed value", () => {
		let state = createCostRowState(baseDto);
		state = changeCostFieldDraft(state, "cogs", "12.50");
		const first = enqueueCostSave(state, "cogs", 1250);
		state = first.nextState;

		// User types a newer value while the first PATCH is still in flight
		state = changeCostFieldDraft(state, "cogs", "15.00");

		state = applyCostSaveSuccess(state, first.request, {
			...baseDto,
			cogs: 1250,
			unitTotalCostCents: 2375,
		});

		expect(state.drafts.cogs).toBe("15.00");
		expect(state.saved.cogs).toBe(1000);
	});

	it("reverts draft and clears failed state on Escape", () => {
		let state = createCostRowState(baseDto);
		state = changeCostFieldDraft(state, "otherCosts", "12.00");
		const req = enqueueCostSave(state, "otherCosts", 1200);
		state = applyCostSaveError(req.nextState, req.request, "Failed");
		expect(hasRowFailedSave(state)).toBe(true);

		state = revertCostFieldDraft(state, "otherCosts");
		expect(state.drafts.otherCosts).toBe("0.00");
		expect(hasRowFailedSave(state)).toBe(false);
		expect(state.saveErrors.otherCosts).toBeUndefined();
	});
});

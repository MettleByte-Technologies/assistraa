import type { SalesChannel } from "../ecommerce/ecommerce.enums";
import {
	calculateSellerFee,
	computeMarginPercent,
} from "../ecommerce/ecommerce.margin";

const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function assertSafeInteger(value: number, name: string): void {
	if (!Number.isSafeInteger(value)) {
		throw new RangeError(`${name} must be a safe integer`);
	}
}

function assertNonNegativeSafeInteger(value: number, name: string): void {
	if (!Number.isSafeInteger(value) || value < 0) {
		throw new RangeError(`${name} must be a non-negative safe integer`);
	}
}

function toSafeNumber(value: bigint, name: string): number {
	if (value < MIN_SAFE_BIGINT || value > MAX_SAFE_BIGINT) {
		throw new RangeError(`${name} exceeds safe integer range`);
	}
	return Number(value);
}

/**
 * Returns true when a raw CSV order status represents a cancelled line
 * (trimmed, case-insensitive, accepting both "cancelled" and "canceled").
 */
export function isCancelledStatus(raw: string): boolean {
	const normalized = raw.trim().toLowerCase();
	return normalized === "cancelled" || normalized === "canceled";
}

/**
 * Returns -1 for cancelled statuses and 1 for all other statuses.
 */
export function lineSign(status: string): -1 | 1 {
	return isCancelledStatus(status) ? -1 : 1;
}

export interface ReportVariantCostsInput {
	cogs: number;
	prepAndLabel: number;
	channelInbound: number;
	shippingCost: number;
	inboundWarehouse: number;
	otherCosts: number;
}

export interface CalculateReportVariantUnitCostInput {
	channel: SalesChannel;
	salesPriceCents: number;
	costs: ReportVariantCostsInput;
}

export interface CalculateReportVariantUnitCostResult {
	sellerFee: number;
	totalCost: number;
}

/**
 * Calculates per-unit seller fee (round-half-up) and total unit cost for a report variant.
 */
export function calculateReportVariantUnitCost(
	input: CalculateReportVariantUnitCostInput,
): CalculateReportVariantUnitCostResult {
	const { channel, salesPriceCents, costs } = input;
	assertNonNegativeSafeInteger(salesPriceCents, "salesPriceCents");
	assertNonNegativeSafeInteger(costs.cogs, "cogs");
	assertNonNegativeSafeInteger(costs.prepAndLabel, "prepAndLabel");
	assertNonNegativeSafeInteger(costs.channelInbound, "channelInbound");
	assertNonNegativeSafeInteger(costs.shippingCost, "shippingCost");
	assertNonNegativeSafeInteger(costs.inboundWarehouse, "inboundWarehouse");
	assertNonNegativeSafeInteger(costs.otherCosts, "otherCosts");

	const sellerFee = calculateSellerFee(salesPriceCents, channel);
	const totalCost =
		BigInt(costs.cogs) +
		BigInt(costs.prepAndLabel) +
		BigInt(costs.channelInbound) +
		BigInt(costs.shippingCost) +
		BigInt(costs.inboundWarehouse) +
		BigInt(costs.otherCosts) +
		BigInt(sellerFee);

	return {
		sellerFee,
		totalCost: toSafeNumber(totalCost, "totalCost"),
	};
}

export interface CalculateSellingPriceInput {
	priceCents: number;
	incentiveCents: number;
	salesChannel?: SalesChannel;
}

/**
 * Calculates per-unit selling price in cents.
 * Incentive is applied only when the sales channel is WALMART; ignored for all others.
 */
export function calculateSellingPriceCents(
	input: CalculateSellingPriceInput,
): number {
	assertNonNegativeSafeInteger(input.priceCents, "priceCents");
	assertNonNegativeSafeInteger(input.incentiveCents, "incentiveCents");

	const effectiveIncentive =
		input.salesChannel === "WALMART" ? BigInt(input.incentiveCents) : 0n;
	return toSafeNumber(
		BigInt(input.priceCents) + effectiveIncentive,
		"sellingPriceCents",
	);
}

export interface CalculateLineTotalsInput {
	status: string;
	salesChannel?: SalesChannel;
	priceCents: number;
	quantity: number;
	discountCents: number;
	incentiveCents: number;
	unitTotalCostCents: number;
}

export interface CalculateLineTotalsResult {
	sales: number;
	cost: number;
}

/**
 * Calculates signed line sales and cost totals in integer cents.
 * Selling Price = priceCents + incentiveCents (WALMART only).
 * Total Sales = (Selling Price * quantity) - discountCents.
 */
export function calculateLineTotals(
	input: CalculateLineTotalsInput,
): CalculateLineTotalsResult {
	assertNonNegativeSafeInteger(input.priceCents, "priceCents");
	assertNonNegativeSafeInteger(input.quantity, "quantity");
	assertNonNegativeSafeInteger(input.discountCents, "discountCents");
	assertNonNegativeSafeInteger(input.incentiveCents, "incentiveCents");
	assertNonNegativeSafeInteger(input.unitTotalCostCents, "unitTotalCostCents");

	const sign = BigInt(lineSign(input.status));
	const effectiveIncentive =
		input.salesChannel === "WALMART" ? BigInt(input.incentiveCents) : 0n;
	const sellingPrice = BigInt(input.priceCents) + effectiveIncentive;
	const sales =
		(sellingPrice * BigInt(input.quantity) - BigInt(input.discountCents)) *
		sign;
	const cost = BigInt(input.unitTotalCostCents) * BigInt(input.quantity) * sign;

	return {
		sales: toSafeNumber(sales, "sales"),
		cost: toSafeNumber(cost, "cost"),
	};
}

export interface CalculateReportTotalsInput {
	totalSales: number;
	totalCost: number;
	canadaProfits: number;
	reimbursementsInput: number;
	fixedExpenses: number;
}

export interface CalculateReportTotalsResult {
	reimbursements: number;
	totalIncome: number;
	operatingExpense: number;
	netProfit: number;
	netProfitPercent: number | null;
}

/**
 * Calculates report-level summary totals and net profit percentage using BigInt math.
 */
export function calculateReportTotals(
	input: CalculateReportTotalsInput,
): CalculateReportTotalsResult {
	assertSafeInteger(input.totalSales, "totalSales");
	assertSafeInteger(input.totalCost, "totalCost");
	assertNonNegativeSafeInteger(input.canadaProfits, "canadaProfits");
	assertNonNegativeSafeInteger(
		input.reimbursementsInput,
		"reimbursementsInput",
	);
	assertNonNegativeSafeInteger(input.fixedExpenses, "fixedExpenses");

	const reimbursementsBig =
		BigInt(input.canadaProfits) + BigInt(input.reimbursementsInput);
	const totalIncomeBig = BigInt(input.totalSales) + reimbursementsBig;
	const operatingExpenseBig =
		BigInt(input.totalCost) + BigInt(input.fixedExpenses);
	const netProfitBig = totalIncomeBig - operatingExpenseBig;

	const reimbursements = toSafeNumber(reimbursementsBig, "reimbursements");
	const totalIncome = toSafeNumber(totalIncomeBig, "totalIncome");
	const operatingExpense = toSafeNumber(
		operatingExpenseBig,
		"operatingExpense",
	);
	const netProfit = toSafeNumber(netProfitBig, "netProfit");
	const netProfitPercent =
		operatingExpense <= 0
			? null
			: computeMarginPercent(netProfit, operatingExpense);

	return {
		reimbursements,
		totalIncome,
		operatingExpense,
		netProfit,
		netProfitPercent,
	};
}

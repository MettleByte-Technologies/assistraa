import type { SalesChannel } from "../ecommerce/ecommerce.enums";
import { computeMarginPercent } from "../ecommerce/ecommerce.margin";
import {
	calculateLineTotals,
	calculateReportVariantUnitCost,
	isCancelledStatus,
	lineSign,
	type ReportVariantCostsInput,
} from "./reports.calc";
import type { ReportSummaryDto } from "./reports.schema";

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

function assertSafeInt(value: number, name: string): void {
	if (!Number.isSafeInteger(value)) {
		throw new RangeError(`${name} must be a safe integer`);
	}
}

function toSafeInt(value: bigint, name: string): number {
	if (value < MIN_SAFE_BIGINT || value > MAX_SAFE_BIGINT) {
		throw new RangeError(`${name} exceeds safe integer range`);
	}
	return Number(value);
}

/**
 * Formats integer cents as a plain decimal string without thousands separators
 * or floating-point arithmetic (e.g. 123456 -> "1234.56", -5 -> "-0.05").
 */
export function centsToDecimalString(cents: number): string {
	assertSafeInt(cents, "cents");
	const b = BigInt(cents);
	const sign = b < 0n ? "-" : "";
	const abs = b < 0n ? -b : b;
	const whole = abs / 100n;
	const frac = (abs % 100n).toString().padStart(2, "0");
	return `${sign}${whole.toString()}.${frac}`;
}

/**
 * Formats integer cents as USD with thousands separators and no floating-point
 * arithmetic (e.g. -123456 -> "-$1,234.56").
 */
export function formatUsd(cents: number): string {
	assertSafeInt(cents, "cents");
	const b = BigInt(cents);
	const sign = b < 0n ? "-" : "";
	const abs = b < 0n ? -b : b;
	const wholeStr = (abs / 100n).toString();
	const grouped = wholeStr.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	const frac = (abs % 100n).toString().padStart(2, "0");
	return `${sign}$${grouped}.${frac}`;
}

/**
 * Formats a percentage (e.g. 12.5 -> "12.50", null -> "") with 2 decimals.
 */
export function formatPercentTwoDecimals(percent: number | null): string {
	if (percent === null) {
		return "";
	}
	if (!Number.isFinite(percent)) {
		throw new RangeError("percent must be finite");
	}
	const hundredths = Math.round(percent * 100);
	return centsToDecimalString(hundredths);
}

const CSV_NEEDS_QUOTING_RE = /[",\r\n]/;

/**
 * Escapes a single CSV field per RFC 4180 (quotes fields containing commas,
 * double quotes, CR, or LF, doubling any internal double quotes).
 */
export function escapeCsvField(value: string): string {
	if (!CSV_NEEDS_QUOTING_RE.test(value)) {
		return value;
	}
	return `"${value.replaceAll('"', '""')}"`;
}

const FORMULA_START_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection on TEXT cells by prefixing an
 * apostrophe when the value starts with =, +, -, @, tab, or CR.
 * Never apply to numeric cells (e.g. "-51.54").
 */
export function neutralizeFormula(text: string): string {
	if (FORMULA_START_RE.test(text)) {
		return `'${text}`;
	}
	return text;
}

/**
 * Neutralizes formula injection for a text cell and applies RFC 4180 escaping.
 */
export function formatCsvTextField(text: string): string {
	return escapeCsvField(neutralizeFormula(text));
}

const MAX_FILENAME_LENGTH = 80;
const DISALLOWED_FILENAME_CHARS_RE = /[/\\"'<>:|?*]/g;

function stripControlChars(value: string): string {
	let out = "";
	for (const ch of value) {
		const code = ch.codePointAt(0);
		if (code !== undefined && (code < 0x20 || code === 0x7f)) {
			continue;
		}
		out += ch;
	}
	return out;
}

function stripNonAscii(value: string): string {
	let out = "";
	for (const ch of value) {
		const code = ch.codePointAt(0);
		if (code !== undefined && code >= 0x20 && code <= 0x7e) {
			out += ch;
		}
	}
	return out;
}

/**
 * Produces an ASCII-safe filename stem (no extension): folds diacritics, strips
 * path separators, quotes, control chars, and non-ASCII characters, collapses
 * whitespace, caps at 80 chars, and falls back to "report" if empty.
 */
export function sanitizeFileName(name: string): string {
	const asciiFolded = name.normalize("NFKD").replace(/\p{Diacritic}/gu, "");
	const noControl = stripControlChars(asciiFolded);
	const noDisallowed = noControl.replace(DISALLOWED_FILENAME_CHARS_RE, "");
	const cleaned = stripNonAscii(noDisallowed)
		.replace(/\s+/g, " ")
		.trim()
		.replace(/^\.+|\.+$/g, "")
		.trim();

	if (cleaned.length === 0) {
		return "report";
	}

	const truncated = cleaned.slice(0, MAX_FILENAME_LENGTH).trim();
	return truncated.length === 0 ? "report" : truncated;
}

/**
 * Encodes a string per RFC 5987 (UTF-8) for use in Content-Disposition filename*.
 */
export function encodeRfc5987Value(value: string): string {
	return encodeURIComponent(value).replace(
		/[!'()*]/g,
		(ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
	);
}

/**
 * Builds a Content-Disposition attachment header with both an ASCII-safe
 * `filename` and a UTF-8 RFC 5987 `filename*` preserving the original name.
 */
export function buildAttachmentContentDisposition(
	originalName: string,
	extension: "csv" | "pdf",
): string {
	const asciiStem = sanitizeFileName(originalName);
	const cleanOriginalStem = stripControlChars(originalName)
		.replace(/[/\\]/g, "")
		.replace(/\s+/g, " ")
		.trim();
	const utf8Stem =
		cleanOriginalStem.length > 0 ? cleanOriginalStem.slice(0, 150) : "report";

	return `attachment; filename="${asciiStem}.${extension}"; filename*=UTF-8''${encodeRfc5987Value(`${utf8Stem}.${extension}`)}`;
}

export interface ExportOrderLineInput {
	status: string;
	salesChannel: SalesChannel;
	priceCents: number;
	quantity: number;
	discountCents: number;
	incentiveCents: number;
	snapshotSalesPriceCents: number;
	costs: ReportVariantCostsInput;
}

export interface ExportOrderLineComputed {
	sign: -1 | 1;
	totalSalesCents: number;
	sellerFeeCents: number;
	cogsCents: number;
	prepAndLabelCents: number;
	channelInboundCents: number;
	shippingCostCents: number;
	inboundWarehouseCents: number;
	otherCostsCents: number;
	totalCostCents: number;
	grossProfitCents: number;
	grossProfitPercent: number | null;
}

/**
 * Computes all exported monetary and percentage columns for a single order line
 * using integer BigInt math and reusing the Verify Costs / Review Orders rules.
 */
export function calculateExportOrderLine(
	input: ExportOrderLineInput,
): ExportOrderLineComputed {
	const sign = lineSign(input.status);
	const { sellerFee: unitSellerFee, totalCost: unitTotalCost } =
		calculateReportVariantUnitCost({
			channel: input.salesChannel,
			salesPriceCents: input.snapshotSalesPriceCents,
			costs: input.costs,
		});

	const { sales: totalSalesCents } = calculateLineTotals({
		status: input.status,
		salesChannel: input.salesChannel,
		priceCents: input.priceCents,
		quantity: input.quantity,
		discountCents: input.discountCents,
		incentiveCents: input.incentiveCents,
		unitTotalCostCents: unitTotalCost,
	});

	const signedQty = BigInt(input.quantity) * BigInt(sign);
	const sellerFeeCents = toSafeInt(
		BigInt(unitSellerFee) * signedQty,
		"sellerFeeCents",
	);
	const cogsCents = toSafeInt(
		BigInt(input.costs.cogs) * signedQty,
		"cogsCents",
	);
	const prepAndLabelCents = toSafeInt(
		BigInt(input.costs.prepAndLabel) * signedQty,
		"prepAndLabelCents",
	);
	const channelInboundCents = toSafeInt(
		BigInt(input.costs.channelInbound) * signedQty,
		"channelInboundCents",
	);
	const shippingCostCents = toSafeInt(
		BigInt(input.costs.shippingCost) * signedQty,
		"shippingCostCents",
	);
	const inboundWarehouseCents = toSafeInt(
		BigInt(input.costs.inboundWarehouse) * signedQty,
		"inboundWarehouseCents",
	);
	const otherCostsCents = toSafeInt(
		BigInt(input.costs.otherCosts) * signedQty,
		"otherCostsCents",
	);

	const totalCostCents = toSafeInt(
		BigInt(sellerFeeCents) +
			BigInt(cogsCents) +
			BigInt(prepAndLabelCents) +
			BigInt(channelInboundCents) +
			BigInt(shippingCostCents) +
			BigInt(inboundWarehouseCents) +
			BigInt(otherCostsCents),
		"totalCostCents",
	);

	const grossProfitCents = toSafeInt(
		BigInt(totalSalesCents) - BigInt(totalCostCents),
		"grossProfitCents",
	);
	const grossProfitPercent =
		totalCostCents <= 0
			? null
			: computeMarginPercent(grossProfitCents, totalCostCents);

	return {
		sign,
		totalSalesCents,
		sellerFeeCents,
		cogsCents,
		prepAndLabelCents,
		channelInboundCents,
		shippingCostCents,
		inboundWarehouseCents,
		otherCostsCents,
		totalCostCents,
		grossProfitCents,
		grossProfitPercent,
	};
}

export interface CostComponentTotalsCents {
	sellerFeeCents: number;
	cogsCents: number;
	prepAndLabelCents: number;
	channelInboundCents: number;
	shippingCostCents: number;
	inboundWarehouseCents: number;
	otherCostsCents: number;
}

export interface StatusBadgeCount {
	label: string;
	count: number;
}

const MAX_STATUS_BADGES = 6;

/**
 * Groups distinct-order counts by status, merges "Cancelled" and "Canceled" into
 * "Cancelled", sorts descending, and collapses anything beyond the top 6 into
 * an "Other" bucket.
 */
export function buildStatusBadges(
	entries: ReadonlyArray<{ status: string; orderCount: number }>,
): StatusBadgeCount[] {
	const buckets = new Map<string, StatusBadgeCount>();

	for (const entry of entries) {
		if (!Number.isSafeInteger(entry.orderCount) || entry.orderCount <= 0) {
			continue;
		}
		const trimmed = entry.status.trim();
		const isCancelled = isCancelledStatus(trimmed);
		const key = isCancelled
			? "__cancelled__"
			: trimmed.length > 0
				? trimmed.toLowerCase()
				: "__unknown__";
		const label = isCancelled
			? "Cancelled"
			: trimmed.length > 0
				? trimmed
				: "Unknown";

		const existing = buckets.get(key);
		if (existing) {
			existing.count += entry.orderCount;
		} else {
			buckets.set(key, { label, count: entry.orderCount });
		}
	}

	const sorted = Array.from(buckets.values()).sort((a, b) => {
		if (b.count !== a.count) return b.count - a.count;
		return a.label.localeCompare(b.label);
	});

	if (sorted.length <= MAX_STATUS_BADGES) {
		return sorted;
	}

	const top = sorted.slice(0, MAX_STATUS_BADGES);
	let otherCount = 0;
	for (const item of sorted.slice(MAX_STATUS_BADGES)) {
		otherCount += item.count;
	}
	return [...top, { label: "Other", count: otherCount }];
}

export class StatementConsistencyError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "StatementConsistencyError";
	}
}

export interface StatementLineItem {
	label: string;
	amountCents: number;
}

export interface StatementModel {
	income: {
		totalSalesCents: number;
		canadaProfitsCents: number;
		reimbursementsCents: number;
		totalIncomeCents: number;
	};
	costs: {
		sellerFeeCents: number;
		cogsCents: number;
		prepAndLabelCents: number;
		channelInboundCents: number;
		shippingCostCents: number;
		inboundWarehouseCents: number;
		otherCostsCents: number;
		totalCostCents: number;
	};
	fixedExpenses: {
		items: StatementLineItem[];
		totalFixedExpensesCents: number;
	};
	summary: {
		operatingExpenseCents: number;
		netProfitCents: number;
		netProfitPercent: number | null;
	};
	statusBadges: StatusBadgeCount[];
}

/**
 * Verifies that cost components and P&L totals match the report's stored
 * snapshot invariants. Throws StatementConsistencyError on any mismatch.
 */
export function assertStatementConsistency(
	summary: ReportSummaryDto,
	components: CostComponentTotalsCents,
): void {
	const { totals } = summary;
	const componentSum =
		BigInt(components.sellerFeeCents) +
		BigInt(components.cogsCents) +
		BigInt(components.prepAndLabelCents) +
		BigInt(components.channelInboundCents) +
		BigInt(components.shippingCostCents) +
		BigInt(components.inboundWarehouseCents) +
		BigInt(components.otherCostsCents);

	if (componentSum !== BigInt(totals.totalCost)) {
		throw new StatementConsistencyError(
			`Cost component sum (${componentSum.toString()}) does not equal snapshot totalCost (${totals.totalCost})`,
		);
	}

	const expectedTotalIncome =
		BigInt(totals.totalSales) + BigInt(totals.reimbursements);
	if (expectedTotalIncome !== BigInt(totals.totalIncome)) {
		throw new StatementConsistencyError(
			`Total income mismatch: expected ${expectedTotalIncome.toString()}, got ${totals.totalIncome}`,
		);
	}

	const expectedOperatingExpense =
		BigInt(totals.totalCost) + BigInt(totals.fixedExpenses);
	if (expectedOperatingExpense !== BigInt(totals.operatingExpense)) {
		throw new StatementConsistencyError(
			`Operating expense mismatch: expected ${expectedOperatingExpense.toString()}, got ${totals.operatingExpense}`,
		);
	}

	const expectedNetProfit =
		BigInt(totals.totalIncome) - BigInt(totals.operatingExpense);
	if (expectedNetProfit !== BigInt(totals.netProfit)) {
		throw new StatementConsistencyError(
			`Net profit mismatch: expected ${expectedNetProfit.toString()}, got ${totals.netProfit}`,
		);
	}
}

/**
 * Validates consistency and builds the typed P&L statement model shared by
 * CSV Summary and PDF generation.
 */
export function buildStatementModel(
	summary: ReportSummaryDto,
	costComponentTotals: CostComponentTotalsCents,
	statusBadges: StatusBadgeCount[],
): StatementModel {
	assertStatementConsistency(summary, costComponentTotals);

	return {
		income: {
			totalSalesCents: summary.totals.totalSales,
			canadaProfitsCents: summary.canadaProfitsCents,
			reimbursementsCents: summary.totals.reimbursements,
			totalIncomeCents: summary.totals.totalIncome,
		},
		costs: {
			sellerFeeCents: costComponentTotals.sellerFeeCents,
			cogsCents: costComponentTotals.cogsCents,
			prepAndLabelCents: costComponentTotals.prepAndLabelCents,
			channelInboundCents: costComponentTotals.channelInboundCents,
			shippingCostCents: costComponentTotals.shippingCostCents,
			inboundWarehouseCents: costComponentTotals.inboundWarehouseCents,
			otherCostsCents: costComponentTotals.otherCostsCents,
			totalCostCents: summary.totals.totalCost,
		},
		fixedExpenses: {
			items: summary.fixedExpenses.map((expense) => ({
				label: expense.name,
				amountCents: expense.amountCents,
			})),
			totalFixedExpensesCents: summary.totals.fixedExpenses,
		},
		summary: {
			operatingExpenseCents: summary.totals.operatingExpense,
			netProfitCents: summary.totals.netProfit,
			netProfitPercent: summary.totals.netProfitPercent,
		},
		statusBadges,
	};
}

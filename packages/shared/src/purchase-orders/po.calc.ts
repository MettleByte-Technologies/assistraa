import type {
	PoLineItemInput,
	PurchaseOrderKpiDto,
	PurchaseOrderListItemDto,
} from "./po.schema";

const CSV_NEEDS_QUOTING_RE = /[",\r\n]/;
const FORMULA_START_RE = /^[=+\-@\t\r]/;

function escapeCsvField(value: string): string {
	if (!CSV_NEEDS_QUOTING_RE.test(value)) {
		return value;
	}
	return `"${value.replaceAll('"', '""')}"`;
}

function neutralizeFormula(text: string): string {
	if (FORMULA_START_RE.test(text)) {
		return `'${text}`;
	}
	return text;
}

function textCell(text: string): string {
	return escapeCsvField(neutralizeFormula(text));
}

function centsToDecimalString(cents: number): string {
	if (!Number.isInteger(cents)) {
		throw new RangeError("cents must be an integer");
	}
	const sign = cents < 0 ? "-" : "";
	const abs = Math.abs(cents);
	return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * Computes integer-cent total for a single PO line item.
 */
export function computeLineItemTotalCents(
	quantity: number,
	unitPriceCents: number,
): number {
	if (!Number.isInteger(quantity) || quantity < 0) {
		throw new RangeError("quantity must be a non-negative integer");
	}
	if (!Number.isInteger(unitPriceCents) || unitPriceCents < 0) {
		throw new RangeError("unitPriceCents must be a non-negative integer");
	}
	const total = quantity * unitPriceCents;
	if (!Number.isSafeInteger(total)) {
		throw new RangeError("Line item total exceeds safe integer cents");
	}
	return total;
}

export interface ComputedPoTotals {
	subtotalCents: number;
	totalCents: number;
	totalUnits: number;
}

/**
 * Computes PO subtotal, grand total, and total units in integer cents.
 */
export function computePoTotals(input: {
	lineItems: readonly Pick<PoLineItemInput, "quantity" | "unitPriceCents">[];
	shippingCostCents?: number;
	dutyCents?: number;
	otherChargesCents?: number;
}): ComputedPoTotals {
	let subtotalCents = 0;
	let totalUnits = 0;

	for (const item of input.lineItems) {
		subtotalCents += computeLineItemTotalCents(
			item.quantity,
			item.unitPriceCents,
		);
		totalUnits += item.quantity;
	}

	const shipping = input.shippingCostCents ?? 0;
	const duty = input.dutyCents ?? 0;
	const other = input.otherChargesCents ?? 0;
	const totalCents = subtotalCents + shipping + duty + other;

	if (!Number.isSafeInteger(totalCents)) {
		throw new RangeError("PO total exceeds safe integer cents");
	}

	return {
		subtotalCents,
		totalCents,
		totalUnits,
	};
}

/**
 * Formats a PO number from optional prefix and sequence number.
 * Example: ("po-2026-", 34) -> "po-2026-34", (null, 34) -> "PO-34"
 */
export function formatPoNumber(
	prefix: string | null | undefined,
	sequenceNumber: number,
): string {
	const cleanPrefix = prefix?.trim();
	if (cleanPrefix && cleanPrefix.length > 0) {
		return `${cleanPrefix}${sequenceNumber}`;
	}
	return `PO-${sequenceNumber}`;
}

/**
 * Computes month-over-month percentage change, returning null when there is no
 * prior-month baseline (0 cents) to compare against.
 */
export function computeValueChangePercent(
	currentMonthCents: number,
	previousMonthCents: number,
): number | null {
	if (previousMonthCents <= 0) {
		return null;
	}
	const pct =
		((currentMonthCents - previousMonthCents) / previousMonthCents) * 100;
	return Math.round(pct * 10) / 10;
}

export interface PoKpiSummaryInput {
	totalPosThisQuarter: number;
	totalValueThisMonthCents: number;
	totalValueLastMonthCents: number;
	awaitingInvoiceCount: number;
	unpaidAmountCents: number;
	unpaidCount: number;
	inboundUnits: number;
	pendingShipmentsCount: number;
}

export function buildPoKpis(input: PoKpiSummaryInput): PurchaseOrderKpiDto {
	return {
		...input,
		valueChangePercent: computeValueChangePercent(
			input.totalValueThisMonthCents,
			input.totalValueLastMonthCents,
		),
	};
}

const PO_CSV_HEADERS = [
	"PO Number",
	"Supplier",
	"PO Date",
	"Delivery To",
	"PO Amount",
	"Invoice Amount",
	"Paid",
	"Recon",
	"PO Status",
] as const;

/**
 * Builds an RFC 4180 CSV export for selected Purchase Orders with formula-injection protection.
 */
export function buildPurchaseOrdersCsv(
	rows: readonly PurchaseOrderListItemDto[],
): string {
	const headerLine = PO_CSV_HEADERS.join(",");
	const dataLines = rows.map((row) =>
		[
			textCell(row.poNumber),
			textCell(row.supplierName),
			textCell(row.poDate),
			textCell(row.warehouseName),
			centsToDecimalString(row.totalCents),
			centsToDecimalString(row.invoiceAmountCents),
			centsToDecimalString(row.paidAmountCents),
			textCell(row.reconStatus),
			textCell(row.status),
		].join(","),
	);
	return [headerLine, ...dataLines].join("\r\n");
}

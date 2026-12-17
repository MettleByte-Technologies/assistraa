import type { MarginRowDto } from "./margin.schema";

const CSV_NEEDS_QUOTING_RE = /[",\r\n]/;

function escapeCsvField(value: string): string {
	if (!CSV_NEEDS_QUOTING_RE.test(value)) {
		return value;
	}
	return `"${value.replaceAll('"', '""')}"`;
}

const FORMULA_START_RE = /^[=+\-@\t\r]/;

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

function moneyCell(cents: number | null): string {
	return cents === null ? "" : centsToDecimalString(cents);
}

function percentCell(percent: number | null): string {
	return percent === null ? "" : percent.toFixed(2);
}

interface MarginExportColumn {
	header: string;
	format: (row: MarginRowDto) => string;
}

export const MARGIN_EXPORT_COLUMNS = [
	{ header: "Brand", format: (row) => textCell(row.brandName) },
	{ header: "SKU", format: (row) => textCell(row.sku) },
	{ header: "Product Name", format: (row) => textCell(row.productName) },
	{ header: "Variant Name", format: (row) => textCell(row.variantName) },
	{ header: "Fulfillment", format: (row) => textCell(row.fulfillment) },
	{ header: "Selling Price", format: (row) => moneyCell(row.sellingPrice) },
	{
		header: "Shipping Charge",
		format: (row) => moneyCell(row.shippingCharged),
	},
	{ header: "Sales Price", format: (row) => moneyCell(row.salesPrice) },
	{ header: "Margin Amount", format: (row) => moneyCell(row.marginAmount) },
	{ header: "Margin %", format: (row) => percentCell(row.marginPercent) },
	{ header: "MAP", format: (row) => moneyCell(row.mapPrice) },
	{ header: "Seller Fees", format: (row) => moneyCell(row.sellerFee) },
	{ header: "COGS", format: (row) => moneyCell(row.cogs) },
	{ header: "Prep & Label", format: (row) => moneyCell(row.prepAndLabel) },
	{
		header: "Channel Inbound",
		format: (row) => moneyCell(row.channelInbound),
	},
	{ header: "Shipping Cost", format: (row) => moneyCell(row.shippingCost) },
	{
		header: "Inbound Warehouse",
		format: (row) => moneyCell(row.inboundWarehouse),
	},
	{ header: "Other costs", format: (row) => moneyCell(row.otherCosts) },
	{ header: "Total Costs", format: (row) => moneyCell(row.totalCosts) },
] as const satisfies readonly MarginExportColumn[];

export const MARGIN_CSV_BOM = "\uFEFF";

/**
 * Builds the downloadable Margin CSV for the given rows: UTF-8 BOM, CRLF line
 * endings, text cells neutralized against spreadsheet formula injection, and
 * money as decimal dollars ("12.34"). Nullable values become empty cells.
 */
export function buildMarginCsv(rows: readonly MarginRowDto[]): string {
	const lines = [
		MARGIN_EXPORT_COLUMNS.map((column) => textCell(column.header)).join(","),
	];
	for (const row of rows) {
		lines.push(
			MARGIN_EXPORT_COLUMNS.map((column) => column.format(row)).join(","),
		);
	}
	return `${MARGIN_CSV_BOM}${lines.join("\r\n")}\r\n`;
}

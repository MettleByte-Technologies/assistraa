import type {
	InventoryRowDto,
	InventoryWarehouseDto,
} from "./inventory.schema";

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

function quantityCell(quantity: number): string {
	if (!Number.isInteger(quantity)) {
		throw new RangeError("quantity must be an integer");
	}
	return String(quantity);
}

interface InventoryExportColumn {
	header: string;
	format: (row: InventoryRowDto) => string;
}

/**
 * Columns of the Inventory CSV: identity, sales price, one column per
 * warehouse, then total stock and value.
 */
export function inventoryExportColumns(
	warehouses: readonly InventoryWarehouseDto[],
): InventoryExportColumn[] {
	return [
		{ header: "Brand", format: (row) => textCell(row.brandName) },
		{ header: "SKU", format: (row) => textCell(row.sku) },
		{ header: "ASIN", format: (row) => textCell(row.asin ?? "") },
		{ header: "Product Name", format: (row) => textCell(row.productName) },
		{ header: "Variant Name", format: (row) => textCell(row.variantName) },
		{ header: "Variant Type", format: (row) => textCell(row.variantTypeName) },
		{ header: "Fulfillment", format: (row) => textCell(row.fulfillment) },
		{
			header: "Sales Price",
			format: (row) => centsToDecimalString(row.salesPrice),
		},
		...warehouses.map((warehouse) => ({
			header: warehouse.name,
			format: (row: InventoryRowDto) =>
				quantityCell(row.stocks[warehouse.id] ?? 0),
		})),
		{ header: "Total Stock", format: (row) => quantityCell(row.totalStock) },
		{ header: "Value", format: (row) => centsToDecimalString(row.value) },
	];
}

export const INVENTORY_CSV_BOM = "\uFEFF";

/**
 * Builds the downloadable Inventory CSV for the given rows: UTF-8 BOM, CRLF
 * line endings, text cells neutralized against spreadsheet formula injection,
 * money as decimal dollars, and one column per warehouse.
 */
export function buildInventoryCsv(
	rows: readonly InventoryRowDto[],
	warehouses: readonly InventoryWarehouseDto[],
): string {
	const columns = inventoryExportColumns(warehouses);
	const lines = [columns.map((column) => textCell(column.header)).join(",")];
	for (const row of rows) {
		lines.push(columns.map((column) => column.format(row)).join(","));
	}
	return `${INVENTORY_CSV_BOM}${lines.join("\r\n")}\r\n`;
}

import { describe, expect, it } from "vitest";
import {
	buildInventoryCsv,
	INVENTORY_CSV_BOM,
	inventoryExportColumns,
} from "./inventory.export";
import type {
	InventoryRowDto,
	InventoryWarehouseDto,
} from "./inventory.schema";

const WAREHOUSE_A: InventoryWarehouseDto = { id: "w-1", name: "East" };
const WAREHOUSE_B: InventoryWarehouseDto = { id: "w-2", name: "West" };

function makeRow(overrides: Partial<InventoryRowDto> = {}): InventoryRowDto {
	return {
		variantId: "v-1",
		brandName: "Acme",
		sku: "SKU-1",
		asin: "B0ABC",
		productName: "Running Shoe",
		variantName: "Blue / 9",
		variantTypeName: "Size",
		fulfillment: "FBA",
		salesPrice: 2500,
		stocks: { "w-1": 4, "w-2": 2 },
		totalStock: 6,
		value: 15_000,
		...overrides,
	};
}

function parseCsvLine(line: string): string[] {
	const cells: string[] = [];
	let current = "";
	let inQuotes = false;
	for (let i = 0; i < line.length; i++) {
		const char = line[i] ?? "";
		if (inQuotes) {
			if (char === '"') {
				if (line[i + 1] === '"') {
					current += '"';
					i++;
				} else {
					inQuotes = false;
				}
			} else {
				current += char;
			}
		} else if (char === '"') {
			inQuotes = true;
		} else if (char === ",") {
			cells.push(current);
			current = "";
		} else {
			current += char;
		}
	}
	cells.push(current);
	return cells;
}

function splitCsv(csv: string): { header: string[]; rows: string[][] } {
	const lines = csv.split("\r\n").filter(Boolean);
	const first = lines[0] ?? "";
	return {
		header: parseCsvLine(first.slice(INVENTORY_CSV_BOM.length)),
		rows: lines.slice(1).map(parseCsvLine),
	};
}

describe("buildInventoryCsv", () => {
	it("writes a BOM, the header row, CRLF line endings and a trailing newline", () => {
		const csv = buildInventoryCsv([], [WAREHOUSE_A]);
		expect(csv).toBe(
			`${INVENTORY_CSV_BOM}${inventoryExportColumns([WAREHOUSE_A])
				.map((column) => column.header)
				.join(",")}\r\n`,
		);
	});

	it("adds one column per warehouse in order", () => {
		const { header } = splitCsv(buildInventoryCsv([], [WAREHOUSE_A, WAREHOUSE_B]));
		const eastIndex = header.indexOf("East");
		expect(eastIndex).toBeGreaterThan(-1);
		expect(header[eastIndex + 1]).toBe("West");
		expect(header.slice(-2)).toEqual(["Total Stock", "Value"]);
	});

	it("formats money as decimal dollars and stock as integers", () => {
		const warehouses = [WAREHOUSE_A, WAREHOUSE_B];
		const { header, rows } = splitCsv(
			buildInventoryCsv([makeRow({ asin: null, value: -5154 })], warehouses),
		);
		const row = rows[0] ?? [];
		const cell = (name: string) => row[header.indexOf(name)];
		expect(cell("Sales Price")).toBe("25.00");
		expect(cell("East")).toBe("4");
		expect(cell("West")).toBe("2");
		expect(cell("Total Stock")).toBe("6");
		expect(cell("Value")).toBe("-51.54");
		expect(cell("ASIN")).toBe("");
	});

	it("writes zero for a warehouse missing from the row stock map", () => {
		const { header, rows } = splitCsv(
			buildInventoryCsv(
				[makeRow({ stocks: { "w-1": 4 }, totalStock: 4 })],
				[WAREHOUSE_A, WAREHOUSE_B],
			),
		);
		const row = rows[0] ?? [];
		expect(row[header.indexOf("West")]).toBe("0");
	});

	it("neutralizes formulas in text cells and quotes separators", () => {
		const csv = buildInventoryCsv(
			[makeRow({ brandName: "=SUM(A1)", sku: "+SKU", productName: 'Say "hi", ok' })],
			[WAREHOUSE_A],
		);
		const line = csv.split("\r\n")[1] ?? "";
		expect(line).toContain('"Say ""hi"", ok"');
		const { header, rows } = splitCsv(csv);
		const row = rows[0] ?? [];
		expect(row[header.indexOf("Brand")]).toBe("'=SUM(A1)");
		expect(row[header.indexOf("SKU")]).toBe("'+SKU");
		expect(row[header.indexOf("Product Name")]).toBe('Say "hi", ok');
	});

	it("neutralizes a warehouse name that starts with a formula character", () => {
		const csv = buildInventoryCsv([], [{ id: "w-3", name: "=Hidden" }]);
		expect(csv.split("\r\n")[0]).toContain("'=Hidden");
	});

	it("never neutralizes money cells that start with a minus sign", () => {
		const { header, rows } = splitCsv(
			buildInventoryCsv([makeRow({ value: -5154 })], [WAREHOUSE_A]),
		);
		const row = rows[0] ?? [];
		expect(row[header.indexOf("Value")]).toBe("-51.54");
	});

	it("writes one line per row in order", () => {
		const { header, rows } = splitCsv(
			buildInventoryCsv(
				[makeRow({ sku: "A" }), makeRow({ sku: "B" })],
				[WAREHOUSE_A],
			),
		);
		const skuIndex = header.indexOf("SKU");
		expect(rows).toHaveLength(2);
		expect((rows[0] ?? [])[skuIndex]).toBe("A");
		expect((rows[1] ?? [])[skuIndex]).toBe("B");
	});
});

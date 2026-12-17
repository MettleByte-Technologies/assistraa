import { describe, expect, it } from "vitest";
import {
	buildMarginCsv,
	MARGIN_CSV_BOM,
	MARGIN_EXPORT_COLUMNS,
} from "./margin.export";
import {
	MARGIN_EDITABLE_FIELD_LABELS,
	MARGIN_EDITABLE_FIELDS,
	type MarginRowDto,
} from "./margin.schema";

function makeRow(overrides: Partial<MarginRowDto> = {}): MarginRowDto {
	return {
		variantId: "v-1",
		brandName: "Acme",
		sku: "SKU-1",
		productName: "Running Shoe",
		variantName: "Blue / 9",
		fulfillment: "FBA",
		channel: "AMAZON",
		sellingPrice: 2000,
		shippingCharged: 500,
		mapPrice: 2500,
		cogs: 1000,
		prepAndLabel: 100,
		channelInbound: 200,
		shippingCost: 300,
		inboundWarehouse: 400,
		otherCosts: 50,
		salesPrice: 2500,
		sellerFee: 375,
		totalCosts: 2425,
		marginAmount: 75,
		marginPercent: 3.09,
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
		header: parseCsvLine(first.slice(MARGIN_CSV_BOM.length)),
		rows: lines.slice(1).map(parseCsvLine),
	};
}

describe("buildMarginCsv", () => {
	it("writes a BOM, the header row, CRLF line endings and a trailing newline", () => {
		const csv = buildMarginCsv([]);
		expect(csv).toBe(
			`${MARGIN_CSV_BOM}${MARGIN_EXPORT_COLUMNS.map((column) => column.header).join(",")}\r\n`,
		);
	});

	it("includes every editable field as a column", () => {
		const { header } = splitCsv(buildMarginCsv([]));
		for (const field of MARGIN_EDITABLE_FIELDS) {
			expect(header).toContain(MARGIN_EDITABLE_FIELD_LABELS[field]);
		}
	});

	it("formats money as decimal dollars and keeps computed values", () => {
		const { header, rows } = splitCsv(
			buildMarginCsv([
				makeRow({ marginAmount: -2550, mapPrice: null, marginPercent: null }),
			]),
		);
		const row = rows[0] ?? [];
		const cell = (name: string) => row[header.indexOf(name)];
		expect(cell("Selling Price")).toBe("20.00");
		expect(cell("Sales Price")).toBe("25.00");
		expect(cell("Margin Amount")).toBe("-25.50");
		expect(cell("MAP")).toBe("");
		expect(cell("Margin %")).toBe("");
		expect(cell("Total Costs")).toBe("24.25");
	});

	it("formats margin percent with two decimals", () => {
		const { header, rows } = splitCsv(buildMarginCsv([makeRow()]));
		const row = rows[0] ?? [];
		expect(row[header.indexOf("Margin %")]).toBe("3.09");
	});

	it("neutralizes formulas in text cells and quotes separators", () => {
		const csv = buildMarginCsv([
			makeRow({
				brandName: "=SUM(A1)",
				sku: "+SKU",
				productName: 'Say "hi", ok',
			}),
		]);
		const line = csv.split("\r\n")[1] ?? "";
		expect(line).toContain('"Say ""hi"", ok"');
		const { header, rows } = splitCsv(csv);
		const row = rows[0] ?? [];
		expect(row[header.indexOf("Brand")]).toBe("'=SUM(A1)");
		expect(row[header.indexOf("SKU")]).toBe("'+SKU");
		expect(row[header.indexOf("Product Name")]).toBe('Say "hi", ok');
	});

	it("never neutralizes money cells that start with a minus sign", () => {
		const { header, rows } = splitCsv(
			buildMarginCsv([makeRow({ marginAmount: -5154 })]),
		);
		const row = rows[0] ?? [];
		expect(row[header.indexOf("Margin Amount")]).toBe("-51.54");
	});

	it("writes one line per row in order", () => {
		const { header, rows } = splitCsv(
			buildMarginCsv([makeRow({ sku: "A" }), makeRow({ sku: "B" })]),
		);
		const skuIndex = header.indexOf("SKU");
		expect(rows).toHaveLength(2);
		expect((rows[0] ?? [])[skuIndex]).toBe("A");
		expect((rows[1] ?? [])[skuIndex]).toBe("B");
	});
});

import { describe, expect, it } from "vitest";
import { MAX_LOOKUP_NAME_LENGTH } from "../ecommerce/ecommerce.schema";
import {
	MAX_PRODUCT_NAME_LENGTH,
	MAX_VARIANT_NAME_LENGTH,
} from "../products/products.schema";
import {
	REPORT_FINALIZE_PHASES,
	REPORT_IMPORT_STATUSES,
} from "./reports.enums";
import {
	detectCsvProblems,
	normalizeFulfillment,
	normalizeProductName,
	normalizeSku,
	normalizeStatus,
	parseCsvPreview,
	parseImportDate,
	parseImportMoney,
	parseImportQuantity,
	REPORT_IMPORT_ERROR_CODES,
	REPORT_MAX_CELL_LENGTH,
	suggestImportMapping,
	validateImportRow,
} from "./reports.import";
import {
	createReportSchema,
	type ReportImportMapping,
	reportImportMappingSchema,
} from "./reports.schema";

const BASE_MAPPING: ReportImportMapping = {
	orderId: 0,
	orderDate: 1,
	orderStatus: 2,
	productName: 3,
	asin: 4,
	quantity: 5,
	itemPrice: 6,
	discount: 7,
	walmartIncentive: 8,
	variantName: 9,
	variantType: 10,
	sku: 11,
	fulfillmentType: 12,
};

function makeRow(overrides: Record<number, string> = {}): string[] {
	const row = [
		"ORD-1001",
		"15-12-26",
		"Shipped",
		"Wireless Mouse",
		"B08N5WRWNW",
		"2",
		"29.99",
		"1.50",
		"0.50",
		"Matte Black",
		"Color",
		"SKU-001",
		"FBA",
	];
	for (const [idx, val] of Object.entries(overrides)) {
		row[Number(idx)] = val;
	}
	return row;
}

describe("createReportSchema & reportImportMappingSchema", () => {
	it("validates createReportSchema date ordering and calendar dates", () => {
		expect(
			createReportSchema.safeParse({
				name: "December Sales",
				salesChannel: "AMAZON",
				dateFrom: "2026-12-01",
				dateTo: "2026-12-31",
			}).success,
		).toBe(true);

		expect(
			createReportSchema.safeParse({
				name: "Same Day",
				salesChannel: "SHOPIFY",
				dateFrom: "2026-12-15",
				dateTo: "2026-12-15",
			}).success,
		).toBe(true);

		expect(
			createReportSchema.safeParse({
				name: "Reversed",
				salesChannel: "WALMART",
				dateFrom: "2026-12-31",
				dateTo: "2026-12-01",
			}).success,
		).toBe(false);

		expect(
			createReportSchema.safeParse({
				name: "Bad Date",
				salesChannel: "AMAZON",
				dateFrom: "2026-02-29",
				dateTo: "2026-03-01",
			}).success,
		).toBe(false);
	});

	it("rejects duplicate column indexes, missing required targets, and out-of-range indexes", () => {
		expect(reportImportMappingSchema.safeParse(BASE_MAPPING).success).toBe(
			true,
		);

		// Missing required target
		const { itemPrice: _omit, ...missingRequired } = BASE_MAPPING;
		expect(reportImportMappingSchema.safeParse(missingRequired).success).toBe(
			false,
		);

		// Duplicate index
		expect(
			reportImportMappingSchema.safeParse({
				...BASE_MAPPING,
				sku: BASE_MAPPING.orderId,
			}).success,
		).toBe(false);

		// Index >= 50
		expect(
			reportImportMappingSchema.safeParse({
				...BASE_MAPPING,
				sku: 50,
			}).success,
		).toBe(false);
	});
});

describe("parseImportDate", () => {
	it("parses 2-digit and 4-digit years and rejects invalid calendar dates", () => {
		expect(parseImportDate("15-12-26")).toEqual({
			year: 2026,
			month: 12,
			day: 15,
		});
		expect(parseImportDate(" 29-02-2024 ")).toEqual({
			year: 2024,
			month: 2,
			day: 29,
		});
		expect(parseImportDate("29-02-24")).toEqual({
			year: 2024,
			month: 2,
			day: 29,
		});

		expect(parseImportDate("")).toEqual({ code: "missing_date" });
		expect(parseImportDate("31-02-26")).toEqual({ code: "invalid_date" });
		expect(parseImportDate("00-01-26")).toEqual({ code: "invalid_date" });
		expect(parseImportDate("29-02-25")).toEqual({ code: "invalid_date" });
		expect(parseImportDate("2026-12-15")).toEqual({ code: "invalid_date" });
	});
});

describe("normalization helpers", () => {
	it("normalizes product names with unicode spaces, tabs, and mixed case", () => {
		expect(normalizeProductName("  Widget\u00A0\tPro \u2003 12-Pack  ")).toBe(
			"widget pro 12-pack",
		);
	});

	it("validates and normalizes SKUs", () => {
		expect(normalizeSku("   ")).toEqual({ sku: null, skuKey: null });
		expect(normalizeSku("  AbC-123  ")).toEqual({
			sku: "AbC-123",
			skuKey: "abc-123",
		});
		expect(normalizeSku("ABC 123")).toEqual({ code: "invalid_sku" });
		expect(normalizeSku("A".repeat(64))).toEqual({
			sku: "A".repeat(64),
			skuKey: "a".repeat(64),
		});
		expect(normalizeSku("A".repeat(65))).toEqual({ code: "invalid_sku" });
	});

	it("normalizes statuses and handles blank as unknown", () => {
		expect(normalizeStatus("  ")).toEqual({
			status: "unknown",
			statusKey: "unknown",
		});
		expect(normalizeStatus("  Cancelled\t ")).toEqual({
			status: "Cancelled",
			statusKey: "cancelled",
		});
	});

	it("normalizes fulfillment types and dropship synonyms", () => {
		expect(normalizeFulfillment("fba")).toBe("FBA");
		expect(normalizeFulfillment(" FBM ")).toBe("FBM");
		expect(normalizeFulfillment("wfs")).toBe("WFS");
		expect(normalizeFulfillment("DROPSHIP")).toBe("DROPSHIP");
		expect(normalizeFulfillment("Drop Ship")).toBe("DROPSHIP");
		expect(normalizeFulfillment("drop-ship")).toBe("DROPSHIP");
		expect(normalizeFulfillment("drop_ship")).toBe("DROPSHIP");
		expect(normalizeFulfillment("")).toBeNull();
		expect(normalizeFulfillment("OTHER")).toBeNull();
	});
});

describe("money and quantity parsers", () => {
	it("parses money with parseMoneyToCents rules", () => {
		expect(parseImportMoney("79.26", { allowBlank: false })).toBe(7926);
		expect(parseImportMoney("", { allowBlank: true })).toBe(0);
		expect(parseImportMoney("", { allowBlank: false })).toEqual({
			code: "invalid_money",
		});
		expect(parseImportMoney("-1.00", { allowBlank: true })).toEqual({
			code: "invalid_money",
		});
		expect(parseImportMoney("1.234", { allowBlank: true })).toEqual({
			code: "invalid_money",
		});
		expect(parseImportMoney("1000000.01", { allowBlank: false })).toEqual({
			code: "invalid_money",
		});
	});

	it("validates quantity bounds 1..100,000", () => {
		expect(parseImportQuantity("1")).toBe(1);
		expect(parseImportQuantity(" 100000 ")).toBe(100_000);
		expect(parseImportQuantity("0")).toEqual({ code: "invalid_quantity" });
		expect(parseImportQuantity("-5")).toEqual({ code: "invalid_quantity" });
		expect(parseImportQuantity("100001")).toEqual({ code: "invalid_quantity" });
		expect(parseImportQuantity("1.5")).toEqual({ code: "invalid_quantity" });
	});
});

describe("validateImportRow", () => {
	it("validates a complete row and supports unmapped optional columns", () => {
		const res = validateImportRow(makeRow(), BASE_MAPPING);
		expect(res).toEqual({
			ok: true,
			row: {
				orderId: "ORD-1001",
				orderDate: { year: 2026, month: 12, day: 15 },
				status: "Shipped",
				statusKey: "shipped",
				productName: "Wireless Mouse",
				productNameKey: "wireless mouse",
				asin: "B08N5WRWNW",
				sku: "SKU-001",
				skuKey: "sku-001",
				variantName: "Matte Black",
				variantType: "Color",
				fulfillmentRaw: "FBA",
				quantity: 2,
				priceCents: 2999,
				discountCents: 150,
				incentiveCents: 50,
			},
		});

		const minimal = validateImportRow(
			["ORD-2", "01-01-26", "Basic Item", "3", "10.00"],
			{
				orderId: 0,
				orderDate: 1,
				productName: 2,
				quantity: 3,
				itemPrice: 4,
			},
		);
		expect(minimal).toEqual({
			ok: true,
			row: {
				orderId: "ORD-2",
				orderDate: { year: 2026, month: 1, day: 1 },
				status: "unknown",
				statusKey: "unknown",
				productName: "Basic Item",
				productNameKey: "basic item",
				asin: null,
				sku: null,
				skuKey: null,
				variantName: null,
				variantType: null,
				fulfillmentRaw: null,
				quantity: 3,
				priceCents: 1000,
				discountCents: 0,
				incentiveCents: 0,
			},
		});
	});

	it("returns exact error codes for every invalid field", () => {
		expect(
			validateImportRow(
				makeRow({ 3: "x".repeat(REPORT_MAX_CELL_LENGTH + 1) }),
				BASE_MAPPING,
			),
		).toEqual({
			ok: false,
			error: { code: "cell_too_long", field: "productName" },
		});
		expect(validateImportRow(makeRow({ 0: "  " }), BASE_MAPPING)).toEqual({
			ok: false,
			error: { code: "missing_order_id", field: "orderId" },
		});
		expect(validateImportRow(makeRow({ 1: "" }), BASE_MAPPING)).toEqual({
			ok: false,
			error: { code: "missing_date", field: "orderDate" },
		});
		expect(validateImportRow(makeRow({ 1: "31-02-26" }), BASE_MAPPING)).toEqual(
			{
				ok: false,
				error: { code: "invalid_date", field: "orderDate" },
			},
		);
		expect(validateImportRow(makeRow({ 3: " \t " }), BASE_MAPPING)).toEqual({
			ok: false,
			error: { code: "missing_product_name", field: "productName" },
		});
		expect(validateImportRow(makeRow({ 5: "0" }), BASE_MAPPING)).toEqual({
			ok: false,
			error: { code: "invalid_quantity", field: "quantity" },
		});
		expect(validateImportRow(makeRow({ 6: "" }), BASE_MAPPING)).toEqual({
			ok: false,
			error: { code: "invalid_price", field: "itemPrice" },
		});
		expect(validateImportRow(makeRow({ 7: "-1" }), BASE_MAPPING)).toEqual({
			ok: false,
			error: { code: "invalid_discount", field: "discount" },
		});
		expect(validateImportRow(makeRow({ 8: "abc" }), BASE_MAPPING)).toEqual({
			ok: false,
			error: { code: "invalid_incentive", field: "walmartIncentive" },
		});
		expect(validateImportRow(makeRow({ 11: "BAD SKU" }), BASE_MAPPING)).toEqual(
			{
				ok: false,
				error: { code: "invalid_sku", field: "sku" },
			},
		);
	});

	it("enforces catalog length and format limits on productName, variantName, variantType, and asin", () => {
		expect(
			validateImportRow(
				makeRow({ 3: "A".repeat(MAX_PRODUCT_NAME_LENGTH) }),
				BASE_MAPPING,
			).ok,
		).toBe(true);
		expect(
			validateImportRow(
				makeRow({ 3: "A".repeat(MAX_PRODUCT_NAME_LENGTH + 1) }),
				BASE_MAPPING,
			),
		).toEqual({
			ok: false,
			error: { code: "product_name_length", field: "productName" },
		});

		expect(
			validateImportRow(
				makeRow({ 9: "V".repeat(MAX_VARIANT_NAME_LENGTH) }),
				BASE_MAPPING,
			).ok,
		).toBe(true);
		expect(
			validateImportRow(
				makeRow({ 9: "V".repeat(MAX_VARIANT_NAME_LENGTH + 1) }),
				BASE_MAPPING,
			),
		).toEqual({
			ok: false,
			error: { code: "variant_name_length", field: "variantName" },
		});

		expect(
			validateImportRow(
				makeRow({ 10: "T".repeat(MAX_LOOKUP_NAME_LENGTH) }),
				BASE_MAPPING,
			).ok,
		).toBe(true);
		expect(
			validateImportRow(
				makeRow({ 10: "T".repeat(MAX_LOOKUP_NAME_LENGTH + 1) }),
				BASE_MAPPING,
			),
		).toEqual({
			ok: false,
			error: { code: "variant_type_length", field: "variantType" },
		});

		expect(
			validateImportRow(makeRow({ 4: "B08N5WRWNW1234567890" }), BASE_MAPPING)
				.ok,
		).toBe(true);
		expect(
			validateImportRow(makeRow({ 4: "B08N5WRWNW12345678901" }), BASE_MAPPING),
		).toEqual({
			ok: false,
			error: { code: "asin_format", field: "asin" },
		});
		expect(
			validateImportRow(makeRow({ 4: "B08N-5WRWNW" }), BASE_MAPPING),
		).toEqual({
			ok: false,
			error: { code: "asin_format", field: "asin" },
		});
	});
});

describe("suggestImportMapping", () => {
	it("maps all 13 targets from the 14-column sample header and leaves Images unmapped", () => {
		const headers = [
			"Amazon Order ID",
			"Order Date",
			"Images",
			"Order Status",
			"Product Name",
			"ASIN",
			"Quantity",
			"Item Price",
			"Discount",
			"Walmart Incentive",
			"Variant Name",
			"Variant Type",
			"Variant SKU",
			"Fulfillment Type",
		];
		expect(suggestImportMapping(headers)).toEqual({
			orderId: 0,
			orderDate: 1,
			orderStatus: 3,
			productName: 4,
			asin: 5,
			quantity: 6,
			itemPrice: 7,
			discount: 8,
			walmartIncentive: 9,
			variantName: 10,
			variantType: 11,
			sku: 12,
			fulfillmentType: 13,
		});
	});

	it("handles synonyms, duplicate headers (first wins), unknown headers, and >50 columns", () => {
		const headers = [
			"Order Number",
			"Purchase Date",
			"Status",
			"Title",
			"Qty",
			"Selling Price",
			"Incentive",
			"SKU",
			"Fulfillment",
			"Order Number",
			"Unknown Column",
			...Array.from({ length: 45 }, (_, i) => `Extra ${i}`),
		];
		const mapped = suggestImportMapping(headers);
		expect(mapped).toEqual({
			orderId: 0,
			orderDate: 1,
			orderStatus: 2,
			productName: 3,
			quantity: 4,
			itemPrice: 5,
			walmartIncentive: 6,
			sku: 7,
			fulfillmentType: 8,
		});
		expect(headers.length).toBeGreaterThan(50);
	});
});

describe("parseCsvPreview", () => {
	it("strips BOM, handles CRLF/LF/CR, skips blank lines, and parses quotes, doubled quotes, commas, and newlines", () => {
		const csv =
			'\uFEFF"Order ID","Product Name",Qty\r\n' +
			"\r\n" +
			'ORD-1,"Widget, ""Pro""\nEdition",2\r' +
			'ORD-2,"Plain, Name",5\n';
		expect(parseCsvPreview(csv, 5)).toEqual({
			header: ["Order ID", "Product Name", "Qty"],
			rows: [
				["ORD-1", 'Widget, "Pro"\nEdition', "2"],
				["ORD-2", "Plain, Name", "5"],
			],
			truncated: false,
		});
	});

	it("drops a cut-off last row when truncated and respects maxRows", () => {
		const csvCutInQuote = 'A,B\n1,2\n3,"unclosed';
		expect(parseCsvPreview(csvCutInQuote, 10)).toEqual({
			header: ["A", "B"],
			rows: [["1", "2"]],
			truncated: true,
		});

		const csvCutChunk = "A,B\n1,2\n3,4\n5,";
		expect(
			parseCsvPreview(csvCutChunk, 10, { isChunkTruncated: true }),
		).toEqual({
			header: ["A", "B"],
			rows: [
				["1", "2"],
				["3", "4"],
			],
			truncated: true,
		});

		const csvMoreThanMax = "A,B\n1,2\n3,4\n5,6\n";
		expect(parseCsvPreview(csvMoreThanMax, 2)).toEqual({
			header: ["A", "B"],
			rows: [
				["1", "2"],
				["3", "4"],
			],
			truncated: true,
		});
	});
});

describe("detectCsvProblems & exported constants", () => {
	it("detects empty, UTF-16 LE/BE, and NUL bytes", () => {
		expect(detectCsvProblems(new Uint8Array([]))).toBe("empty");
		expect(detectCsvProblems(new Uint8Array([0xff, 0xfe, 0x41]))).toBe("utf16");
		expect(detectCsvProblems(new Uint8Array([0xfe, 0xff, 0x00]))).toBe("utf16");
		expect(detectCsvProblems(new Uint8Array([0x41, 0x00, 0x42]))).toBe(
			"nul_bytes",
		);
		expect(
			detectCsvProblems(new Uint8Array([0xef, 0xbb, 0xbf, 0x41])),
		).toBeNull();
	});

	it("exports error codes, finalize phases, and import statuses", () => {
		expect(REPORT_IMPORT_ERROR_CODES).toContain("column_count");
		expect(REPORT_IMPORT_ERROR_CODES).toContain("invalid_sku");
		expect(REPORT_FINALIZE_PHASES).toEqual([
			"DEDUPING",
			"ENSURING_LOOKUPS",
			"MATCHING_VARIANTS",
			"CREATING_PRODUCTS",
			"CREATING_VARIANTS",
			"COPYING_COSTS",
			"INSERTING_ORDER_LINES",
			"COMPLETED",
		]);
		expect(REPORT_IMPORT_STATUSES).toContain("UPLOADING");
	});
});

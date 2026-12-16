import type { FulfillmentType } from "../ecommerce/ecommerce.enums";
import { parseMoneyToCents } from "../ecommerce/ecommerce.money";
import {
	MAX_LOOKUP_NAME_LENGTH,
	MAX_MONEY_CENTS,
	normalizeLookupName,
} from "../ecommerce/ecommerce.schema";
import {
	ASIN_REGEX,
	MAX_PRODUCT_NAME_LENGTH,
	MAX_SKU_LENGTH,
	MAX_VARIANT_NAME_LENGTH,
} from "../products/products.schema";
import {
	type ReportImportMapping,
	reportLineQuantitySchema,
} from "./reports.schema";

export const REPORT_MAX_CELL_LENGTH = 2_000;
export const REPORT_UNKNOWN_STATUS = "unknown";

export const REPORT_IMPORT_ERROR_CODES = [
	"column_count",
	"cell_too_long",
	"missing_order_id",
	"missing_date",
	"invalid_date",
	"missing_product_name",
	"product_name_length",
	"variant_name_length",
	"variant_type_length",
	"asin_format",
	"invalid_quantity",
	"invalid_price",
	"invalid_discount",
	"invalid_incentive",
	"invalid_sku",
] as const;

export type ReportImportErrorCode = (typeof REPORT_IMPORT_ERROR_CODES)[number];

export interface ParsedImportDate {
	year: number;
	month: number;
	day: number;
}

export interface ValidatedImportRow {
	orderId: string;
	orderDate: ParsedImportDate;
	status: string;
	statusKey: string;
	productName: string;
	productNameKey: string;
	asin: string | null;
	sku: string | null;
	skuKey: string | null;
	variantName: string | null;
	variantType: string | null;
	fulfillmentRaw: string | null;
	quantity: number;
	priceCents: number;
	discountCents: number;
	incentiveCents: number;
}

export type ValidateImportRowResult =
	| { ok: true; row: ValidatedImportRow }
	| { ok: false; error: { code: ReportImportErrorCode; field: string } };

const DATE_REGEX = /^(\d{2})-(\d{2})-(\d{2}|\d{4})$/;
const DIGITS_ONLY_REGEX = /^\d+$/;

function collapseWhitespace(raw: string): string {
	return raw.trim().replace(/\s+/g, " ");
}

/**
 * Parses DD-MM-YY (20YY) or DD-MM-YYYY strictly as a real calendar date.
 */
export function parseImportDate(
	raw: string,
): ParsedImportDate | { code: "missing_date" | "invalid_date" } {
	const trimmed = raw.trim();
	if (!trimmed) {
		return { code: "missing_date" };
	}

	const match = DATE_REGEX.exec(trimmed);
	if (!match) {
		return { code: "invalid_date" };
	}

	const day = Number(match[1]);
	const month = Number(match[2]);
	const yearStr = match[3] ?? "";
	const year = yearStr.length === 2 ? 2000 + Number(yearStr) : Number(yearStr);

	if (month < 1 || month > 12 || day < 1 || day > 31) {
		return { code: "invalid_date" };
	}

	const check = new Date(Date.UTC(year, month - 1, day));
	if (
		check.getUTCFullYear() !== year ||
		check.getUTCMonth() !== month - 1 ||
		check.getUTCDate() !== day
	) {
		return { code: "invalid_date" };
	}

	return { year, month, day };
}

/** Normalizes product name for uniqueness & matching (trimmed, inner whitespace collapsed, lowercase). */
export function normalizeProductName(raw: string): string {
	return collapseWhitespace(raw).toLowerCase();
}

/** Normalizes SKU; blank returns null, inner whitespace or >64 chars returns an error code. */
export function normalizeSku(
	raw: string,
): { sku: string | null; skuKey: string | null } | { code: "invalid_sku" } {
	const trimmed = raw.trim();
	if (!trimmed) {
		return { sku: null, skuKey: null };
	}
	if (trimmed.length > MAX_SKU_LENGTH || /\s/.test(trimmed)) {
		return { code: "invalid_sku" };
	}
	return { sku: trimmed, skuKey: trimmed.toLowerCase() };
}

/** Normalizes order status; blank becomes "unknown". */
export function normalizeStatus(raw: string): {
	status: string;
	statusKey: string;
} {
	const collapsed = collapseWhitespace(raw);
	if (!collapsed) {
		return {
			status: REPORT_UNKNOWN_STATUS,
			statusKey: REPORT_UNKNOWN_STATUS,
		};
	}
	return {
		status: collapsed,
		statusKey: collapsed.toLowerCase(),
	};
}

/** Normalizes fulfillment type from CSV text, returning null when blank or unrecognized. */
export function normalizeFulfillment(raw: string): FulfillmentType | null {
	const collapsed = collapseWhitespace(raw).toLowerCase();
	if (!collapsed) return null;
	if (collapsed === "fba") return "FBA";
	if (collapsed === "fbm") return "FBM";
	if (collapsed === "wfs") return "WFS";
	if (
		collapsed === "dropship" ||
		collapsed === "drop ship" ||
		collapsed === "drop-ship" ||
		collapsed === "drop_ship"
	) {
		return "DROPSHIP";
	}
	return null;
}

/** Parses non-negative CSV money using parseMoneyToCents, enforcing MAX_MONEY_CENTS. */
export function parseImportMoney(
	raw: string,
	options: { allowBlank: boolean },
): number | { code: "invalid_money" } {
	const trimmed = raw.trim();
	if (!trimmed) {
		return options.allowBlank ? 0 : { code: "invalid_money" };
	}
	try {
		const cents = parseMoneyToCents(trimmed);
		if (cents > MAX_MONEY_CENTS) {
			return { code: "invalid_money" };
		}
		return cents;
	} catch {
		return { code: "invalid_money" };
	}
}

/** Parses CSV quantity as an integer in 1..100,000. */
export function parseImportQuantity(
	raw: string,
): number | { code: "invalid_quantity" } {
	const trimmed = raw.trim();
	if (!DIGITS_ONLY_REGEX.test(trimmed)) {
		return { code: "invalid_quantity" };
	}
	const parsed = Number(trimmed);
	if (!reportLineQuantitySchema.safeParse(parsed).success) {
		return { code: "invalid_quantity" };
	}
	return parsed;
}

function readOptionalCell(
	rawCells: readonly string[],
	idx: number | undefined,
): string | null {
	if (idx === undefined) return null;
	const value = rawCells[idx];
	if (value === undefined) return null;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}

const MAPPED_FIELDS: ReadonlyArray<keyof ReportImportMapping> = [
	"orderId",
	"orderDate",
	"productName",
	"quantity",
	"itemPrice",
	"orderStatus",
	"asin",
	"discount",
	"walmartIncentive",
	"variantName",
	"variantType",
	"sku",
	"fulfillmentType",
];

/** Validates and normalizes a single CSV data row against the column mapping. */
export function validateImportRow(
	rawCells: readonly string[],
	mapping: ReportImportMapping,
): ValidateImportRowResult {
	for (const field of MAPPED_FIELDS) {
		const idx = mapping[field];
		if (idx === undefined) continue;
		const cell = rawCells[idx];
		if (cell !== undefined && cell.length > REPORT_MAX_CELL_LENGTH) {
			return { ok: false, error: { code: "cell_too_long", field } };
		}
	}

	const orderId = (rawCells[mapping.orderId] ?? "").trim();
	if (!orderId) {
		return { ok: false, error: { code: "missing_order_id", field: "orderId" } };
	}

	const dateResult = parseImportDate(rawCells[mapping.orderDate] ?? "");
	if ("code" in dateResult) {
		return {
			ok: false,
			error: { code: dateResult.code, field: "orderDate" },
		};
	}

	const productName = normalizeLookupName(rawCells[mapping.productName] ?? "");
	if (!productName) {
		return {
			ok: false,
			error: { code: "missing_product_name", field: "productName" },
		};
	}
	if (productName.length > MAX_PRODUCT_NAME_LENGTH) {
		return {
			ok: false,
			error: { code: "product_name_length", field: "productName" },
		};
	}
	const productNameKey = productName.toLowerCase();

	const asin = readOptionalCell(rawCells, mapping.asin);
	if (asin !== null && !ASIN_REGEX.test(asin)) {
		return {
			ok: false,
			error: { code: "asin_format", field: "asin" },
		};
	}

	const rawVariantName = readOptionalCell(rawCells, mapping.variantName);
	const variantName =
		rawVariantName !== null ? normalizeLookupName(rawVariantName) : null;
	if (variantName !== null && variantName.length > MAX_VARIANT_NAME_LENGTH) {
		return {
			ok: false,
			error: { code: "variant_name_length", field: "variantName" },
		};
	}

	const rawVariantType = readOptionalCell(rawCells, mapping.variantType);
	const variantType =
		rawVariantType !== null ? normalizeLookupName(rawVariantType) : null;
	if (variantType !== null && variantType.length > MAX_LOOKUP_NAME_LENGTH) {
		return {
			ok: false,
			error: { code: "variant_type_length", field: "variantType" },
		};
	}

	const quantityResult = parseImportQuantity(rawCells[mapping.quantity] ?? "");
	if (typeof quantityResult !== "number") {
		return {
			ok: false,
			error: { code: "invalid_quantity", field: "quantity" },
		};
	}

	const priceResult = parseImportMoney(rawCells[mapping.itemPrice] ?? "", {
		allowBlank: false,
	});
	if (typeof priceResult !== "number") {
		return {
			ok: false,
			error: { code: "invalid_price", field: "itemPrice" },
		};
	}

	const discountRaw =
		mapping.discount !== undefined ? (rawCells[mapping.discount] ?? "") : "";
	const discountResult = parseImportMoney(discountRaw, { allowBlank: true });
	if (typeof discountResult !== "number") {
		return {
			ok: false,
			error: { code: "invalid_discount", field: "discount" },
		};
	}

	const incentiveRaw =
		mapping.walmartIncentive !== undefined
			? (rawCells[mapping.walmartIncentive] ?? "")
			: "";
	const incentiveResult = parseImportMoney(incentiveRaw, { allowBlank: true });
	if (typeof incentiveResult !== "number") {
		return {
			ok: false,
			error: { code: "invalid_incentive", field: "walmartIncentive" },
		};
	}

	const skuRaw = mapping.sku !== undefined ? (rawCells[mapping.sku] ?? "") : "";
	const skuResult = normalizeSku(skuRaw);
	if ("code" in skuResult) {
		return { ok: false, error: { code: "invalid_sku", field: "sku" } };
	}

	const statusRaw =
		mapping.orderStatus !== undefined
			? (rawCells[mapping.orderStatus] ?? "")
			: "";
	const { status, statusKey } = normalizeStatus(statusRaw);

	return {
		ok: true,
		row: {
			orderId,
			orderDate: dateResult,
			status,
			statusKey,
			productName,
			productNameKey,
			asin,
			sku: skuResult.sku,
			skuKey: skuResult.skuKey,
			variantName,
			variantType,
			fulfillmentRaw: readOptionalCell(rawCells, mapping.fulfillmentType),
			quantity: quantityResult,
			priceCents: priceResult,
			discountCents: discountResult,
			incentiveCents: incentiveResult,
		},
	};
}

export type ImportTargetField = keyof ReportImportMapping;

export const REPORT_IMPORT_TARGET_FIELDS: readonly ImportTargetField[] = [
	"orderId",
	"orderDate",
	"orderStatus",
	"productName",
	"asin",
	"quantity",
	"itemPrice",
	"discount",
	"walmartIncentive",
	"variantName",
	"variantType",
	"sku",
	"fulfillmentType",
] as const;

const HEADER_SYNONYMS: Record<ImportTargetField, readonly string[]> = {
	orderId: ["amazonorderid", "orderid", "ordernumber"],
	orderDate: ["orderdate", "purchasedate"],
	orderStatus: ["orderstatus", "status"],
	productName: ["productname", "product", "itemname", "title"],
	asin: ["asin"],
	quantity: ["quantity", "qty"],
	itemPrice: ["itemprice", "price", "unitprice", "sellingprice"],
	discount: ["discount"],
	walmartIncentive: ["walmartincentive", "incentive"],
	variantName: ["variantname"],
	variantType: ["varianttype"],
	sku: ["variantsku", "sku"],
	fulfillmentType: ["fulfillmenttype", "fulfillment"],
};

function normalizeHeaderForMatch(header: string): string {
	return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Matches normalized CSV headers against exact synonym lists.
 * Each column is used at most once; first match in column order wins.
 */
export function suggestImportMapping(
	headers: readonly string[],
): Partial<Record<ImportTargetField, number>> {
	const mapping: Partial<Record<ImportTargetField, number>> = {};

	for (let colIdx = 0; colIdx < headers.length; colIdx++) {
		const normalized = normalizeHeaderForMatch(headers[colIdx] ?? "");
		if (!normalized) continue;

		for (const target of REPORT_IMPORT_TARGET_FIELDS) {
			if (mapping[target] !== undefined) continue;
			if (HEADER_SYNONYMS[target].includes(normalized)) {
				mapping[target] = colIdx;
				break;
			}
		}
	}

	return mapping;
}

export interface CsvPreviewResult {
	header: string[];
	rows: string[][];
	truncated: boolean;
}

/**
 * Pure RFC 4180 parser for the first preview chunk of a CSV file.
 * Strips UTF-8 BOM, supports quoted fields/commas/newlines/doubled quotes,
 * handles CRLF/LF/CR, skips blank lines, and drops a cut-off last row.
 */
export function parseCsvPreview(
	text: string,
	maxRows = 5,
	options?: { isChunkTruncated?: boolean },
): CsvPreviewResult {
	const clean = text.startsWith("\uFEFF") ? text.slice(1) : text;
	const records: string[][] = [];
	let currentRow: string[] = [];
	let currentField = "";
	let inQuotes = false;
	let wasCutOff = false;

	for (let i = 0; i < clean.length; i++) {
		const ch = clean[i] ?? "";

		if (inQuotes) {
			if (ch === '"') {
				if (clean[i + 1] === '"') {
					currentField += '"';
					i += 1;
				} else {
					inQuotes = false;
				}
			} else {
				currentField += ch;
			}
			continue;
		}

		if (ch === '"' && currentField.length === 0) {
			inQuotes = true;
		} else if (ch === ",") {
			currentRow.push(currentField);
			currentField = "";
		} else if (ch === "\r") {
			currentRow.push(currentField);
			records.push(currentRow);
			currentRow = [];
			currentField = "";
			if (clean[i + 1] === "\n") {
				i += 1;
			}
		} else if (ch === "\n") {
			currentRow.push(currentField);
			records.push(currentRow);
			currentRow = [];
			currentField = "";
		} else {
			currentField += ch;
		}
	}

	if (inQuotes) {
		wasCutOff = true;
	} else if (currentField.length > 0 || currentRow.length > 0) {
		if (options?.isChunkTruncated) {
			wasCutOff = true;
		} else {
			currentRow.push(currentField);
			records.push(currentRow);
		}
	}

	const nonBlank = records.filter((row) =>
		row.some((cell) => cell.trim() !== ""),
	);
	if (nonBlank.length === 0) {
		return { header: [], rows: [], truncated: wasCutOff };
	}

	const header = nonBlank[0] ?? [];
	const dataRows = nonBlank.slice(1);
	const limit = Math.max(0, maxRows);
	const rows = dataRows.slice(0, limit);
	const truncated = wasCutOff || dataRows.length > limit;

	return { header, rows, truncated };
}

export type CsvByteProblem = "utf16" | "nul_bytes" | "empty";

export function detectCsvProblems(bytes: Uint8Array): CsvByteProblem | null {
	if (bytes.length === 0) {
		return "empty";
	}
	if (
		bytes.length >= 2 &&
		((bytes[0] === 0xff && bytes[1] === 0xfe) ||
			(bytes[0] === 0xfe && bytes[1] === 0xff))
	) {
		return "utf16";
	}
	if (bytes.includes(0x00)) {
		return "nul_bytes";
	}
	return null;
}

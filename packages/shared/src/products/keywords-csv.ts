import { PRODUCT_CONTENT_LIMITS } from "./product-content";

export const KEYWORDS_CSV_MAX_BYTES = 200 * 1024;
export const KEYWORDS_CSV_TEMPLATE = "keyword\n";

export interface KeywordsCsvImportSummary {
	toAdd: string[];
	addedCount: number;
	duplicatesSkipped: number;
	invalidSkipped: number;
	overLimitSkipped: number;
	totalRows: number;
}

/**
 * Minimal RFC-4180 CSV parser handling UTF-8 BOM, CRLF/LF, quoted fields,
 * escaped double quotes (""), and commas inside quotes.
 */
export function parseCsvRows(rawText: string): string[][] {
	const text = rawText.startsWith("\uFEFF") ? rawText.slice(1) : rawText;
	if (text.length === 0) return [];

	const rows: string[][] = [];
	let currentRow: string[] = [];
	let currentField = "";
	let inQuotes = false;

	for (let i = 0; i < text.length; i++) {
		const ch = text[i] ?? "";

		if (inQuotes) {
			if (ch === '"') {
				if (text[i + 1] === '"') {
					currentField += '"';
					i++;
				} else {
					inQuotes = false;
				}
			} else {
				currentField += ch;
			}
			continue;
		}

		if (ch === '"') {
			inQuotes = true;
			continue;
		}

		if (ch === ",") {
			currentRow.push(currentField);
			currentField = "";
			continue;
		}

		if (ch === "\r" || ch === "\n") {
			if (ch === "\r" && text[i + 1] === "\n") {
				i++;
			}
			currentRow.push(currentField);
			rows.push(currentRow);
			currentRow = [];
			currentField = "";
			continue;
		}

		currentField += ch;
	}

	if (inQuotes || currentField.length > 0 || currentRow.length > 0) {
		currentRow.push(currentField);
		rows.push(currentRow);
	}

	return rows;
}

export function analyzeKeywordsCsv(
	rawText: string,
	existingKeywords: readonly string[],
): KeywordsCsvImportSummary {
	const rows = parseCsvRows(rawText).filter((row) =>
		row.some((cell) => cell.trim().length > 0),
	);

	if (rows.length === 0) {
		return {
			toAdd: [],
			addedCount: 0,
			duplicatesSkipped: 0,
			invalidSkipped: 0,
			overLimitSkipped: 0,
			totalRows: 0,
		};
	}

	const firstRow = rows[0] ?? [];
	const keywordColIdx = firstRow.findIndex(
		(cell) => cell.trim().toLowerCase() === "keyword",
	);
	const hasHeader = keywordColIdx !== -1;
	const colIndex = hasHeader ? keywordColIdx : 0;
	const dataRows = hasHeader ? rows.slice(1) : rows;

	const seen = new Set(existingKeywords.map((k) => k.toLowerCase()));
	const toAdd: string[] = [];
	let duplicatesSkipped = 0;
	let invalidSkipped = 0;
	let overLimitSkipped = 0;

	for (const row of dataRows) {
		const rawCell = (row[colIndex] ?? "").trim();
		if (rawCell.length === 0) {
			invalidSkipped++;
			continue;
		}
		if (
			rawCell.length > PRODUCT_CONTENT_LIMITS.keywordMaxLength ||
			/[,\r\n]/.test(rawCell)
		) {
			invalidSkipped++;
			continue;
		}
		const lower = rawCell.toLowerCase();
		if (seen.has(lower)) {
			duplicatesSkipped++;
			continue;
		}
		if (
			existingKeywords.length + toAdd.length >=
			PRODUCT_CONTENT_LIMITS.keywordsMaxCount
		) {
			overLimitSkipped++;
			continue;
		}
		seen.add(lower);
		toAdd.push(rawCell);
	}

	return {
		toAdd,
		addedCount: toAdd.length,
		duplicatesSkipped,
		invalidSkipped,
		overLimitSkipped,
		totalRows: dataRows.length,
	};
}

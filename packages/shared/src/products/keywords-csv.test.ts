import { describe, expect, it } from "vitest";
import {
	analyzeKeywordsCsv,
	KEYWORDS_CSV_MAX_BYTES,
	parseCsvRows,
} from "./keywords-csv";

describe("keywords-csv", () => {
	it("parses UTF-8 BOM, CRLF/LF, quoted fields, escaped quotes, and commas inside quotes", () => {
		const raw =
			'\uFEFFkeyword,notes\r\n"wireless mouse",ok\r\n"quoted ""pro"" key",x\n"bad, comma",y\r\n';
		const rows = parseCsvRows(raw);
		expect(rows).toEqual([
			["keyword", "notes"],
			["wireless mouse", "ok"],
			['quoted "pro" key', "x"],
			["bad, comma", "y"],
		]);

		const summary = analyzeKeywordsCsv(raw, ["Wireless Mouse"]);
		expect(summary).toEqual({
			toAdd: ['quoted "pro" key'],
			addedCount: 1,
			duplicatesSkipped: 1,
			invalidSkipped: 1,
			overLimitSkipped: 0,
			totalRows: 3,
		});
	});

	it("handles headerless CSVs, empty files, over-80 char rows, and the 100 keyword limit", () => {
		expect(analyzeKeywordsCsv("", [])).toEqual({
			toAdd: [],
			addedCount: 0,
			duplicatesSkipped: 0,
			invalidSkipped: 0,
			overLimitSkipped: 0,
			totalRows: 0,
		});

		const headerless = `alpha\n${"a".repeat(81)}\nbeta\n`;
		const existing = Array.from({ length: 99 }, (_, i) => `k-${i}`);
		const summary = analyzeKeywordsCsv(headerless, existing);
		expect(summary).toEqual({
			toAdd: ["alpha"],
			addedCount: 1,
			duplicatesSkipped: 0,
			invalidSkipped: 1,
			overLimitSkipped: 1,
			totalRows: 3,
		});
		expect(KEYWORDS_CSV_MAX_BYTES).toBe(200 * 1024);
	});
});

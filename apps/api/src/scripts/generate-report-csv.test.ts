import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
	csvEscape,
	generateReportCsv,
	REPORT_CSV_HEADERS,
	resolveTmpOutputPath,
} from "./generate-report-csv";

const tempDirs: string[] = [];

function makeTempCwd(): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "report-csv-test-"));
	tempDirs.push(dir);
	return dir;
}

afterAll(() => {
	for (const dir of tempDirs) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe("generate-report-csv", () => {
	it("escapes CSV fields containing commas, quotes, or newlines", () => {
		expect(csvEscape("Plain")).toBe("Plain");
		expect(csvEscape('Widget "Pro", 12-Pack')).toBe(
			'"Widget ""Pro"", 12-Pack"',
		);
		expect(csvEscape("Line1\nLine2")).toBe('"Line1\nLine2"');
	});

	it("refuses to write outside tmp/", () => {
		const cwd = makeTempCwd();
		expect(() => resolveTmpOutputPath("../outside.csv", cwd)).toThrow();
		expect(() => resolveTmpOutputPath("src/outside.csv", cwd)).toThrow();
		expect(() => resolveTmpOutputPath("tmp", cwd)).toThrow();
		expect(resolveTmpOutputPath("tmp/report.csv", cwd)).toBe(
			path.join(cwd, "tmp", "report.csv"),
		);
	});

	it("generates identical bytes for 1,000 rows with the same seed", async () => {
		const cwd = makeTempCwd();
		const baseOptions = {
			rows: 1_000,
			skus: 100,
			seed: 42,
			blankSkuRate: 0.02,
			duplicateRate: 0.03,
			cancelledRate: 0.05,
			bom: false,
		};

		const first = await generateReportCsv(
			{ ...baseOptions, out: "tmp/run-1.csv" },
			cwd,
		);
		const second = await generateReportCsv(
			{ ...baseOptions, out: "tmp/run-2.csv" },
			cwd,
		);

		const bytes1 = fs.readFileSync(first.outputPath);
		const bytes2 = fs.readFileSync(second.outputPath);
		expect(bytes1.equals(bytes2)).toBe(true);

		const text = bytes1.toString("utf8");
		expect(text.includes("\r\n")).toBe(true);
		const lines = text.trimEnd().split("\r\n");
		expect(lines).toHaveLength(1_001);
		expect(lines[0]).toBe(REPORT_CSV_HEADERS.join(","));
	});

	it("matches the header line in docs/samples/report-csv-format.csv", () => {
		const samplePath = path.resolve(
			import.meta.dirname,
			"../../../../docs/samples/report-csv-format.csv",
		);
		const raw = fs.readFileSync(samplePath, "utf8").replace(/^\uFEFF/, "");
		const firstLine = raw.split(/\r?\n/, 1)[0];
		expect(firstLine).toBe(REPORT_CSV_HEADERS.join(","));
	});
});

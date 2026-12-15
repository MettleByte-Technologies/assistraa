import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const REPORT_CSV_HEADERS = [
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
] as const;

export interface GenerateReportCsvOptions {
	rows: number;
	skus: number;
	out: string;
	seed: number;
	blankSkuRate: number;
	duplicateRate: number;
	cancelledRate: number;
	bom: boolean;
}

const FULFILLMENT_POOL = ["FBA", "FBM", "WFS", "DROPSHIP", ""] as const;
const VARIANT_TYPES = ["Color", "Size", "Pack"] as const;
const VARIANT_NAMES = [
	"Matte Black",
	"Arctic White",
	"2-Pack",
	"Large",
	"Standard",
] as const;
const PRODUCT_NAMES = [
	"Wireless Mouse",
	'Widget "Pro", 12-Pack',
	"USB-C Braided Cable, 2m",
	'Aluminum Stand "Lite"',
	"Mechanical Keyboard, 75%",
	"Desk Mat, XL",
] as const;

/** Mulberry32 deterministic PRNG. */
function createRng(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

/** Escapes a single CSV field per RFC 4180. */
export function csvEscape(value: string): string {
	if (
		value.includes(",") ||
		value.includes('"') ||
		value.includes("\n") ||
		value.includes("\r")
	) {
		return `"${value.replace(/"/g, '""')}"`;
	}
	return value;
}

function formatCentsDecimal(cents: number): string {
	const whole = Math.floor(cents / 100);
	const frac = cents % 100;
	return `${whole}.${String(frac).padStart(2, "0")}`;
}

function formatDateDdMmYy(dayIndex: number): string {
	const baseUtc = Date.UTC(2026, 0, 1) + dayIndex * 86_400_000;
	const d = new Date(baseUtc);
	const dd = String(d.getUTCDate()).padStart(2, "0");
	const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
	const yy = String(d.getUTCFullYear() % 100).padStart(2, "0");
	return `${dd}-${mm}-${yy}`;
}

/**
 * Resolves the output path and refuses any target outside `<cwd>/tmp/`.
 */
export function resolveTmpOutputPath(
	outPath: string,
	cwd: string = process.cwd(),
): string {
	const tmpRoot = path.resolve(cwd, "tmp");
	const resolved = path.resolve(cwd, outPath);
	const relative = path.relative(tmpRoot, resolved);
	if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
		throw new Error(
			`Refusing to write outside tmp/: "${outPath}" resolves to "${resolved}"`,
		);
	}
	return resolved;
}

function formatCsvRow(fields: readonly string[]): string {
	return `${fields.map(csvEscape).join(",")}\r\n`;
}

async function writeChunk(
	stream: fs.WriteStream,
	chunk: string,
): Promise<void> {
	if (!stream.write(chunk)) {
		await once(stream, "drain");
	}
}

/**
 * Streams a deterministic benchmark report CSV file to disk.
 */
export async function generateReportCsv(
	options: GenerateReportCsvOptions,
	cwd: string = process.cwd(),
): Promise<{ outputPath: string; rowsWritten: number }> {
	if (!Number.isInteger(options.rows) || options.rows < 0) {
		throw new RangeError("rows must be a non-negative integer");
	}
	if (!Number.isInteger(options.skus) || options.skus < 1) {
		throw new RangeError("skus must be a positive integer");
	}

	const outputPath = resolveTmpOutputPath(options.out, cwd);
	fs.mkdirSync(path.dirname(outputPath), { recursive: true });

	const rng = createRng(options.seed);
	const stream = fs.createWriteStream(outputPath, { encoding: "utf8" });

	const skuPool = Array.from(
		{ length: options.skus },
		(_, i) => `SKU-${String(i + 1).padStart(5, "0")}`,
	);
	const recentRows: string[] = [];

	let orderSeq = 100_000;
	let currentOrderId = `ORD-${orderSeq}`;
	let currentOrderDate = formatDateDdMmYy(0);
	let remainingLinesInOrder = 0;

	try {
		if (options.bom) {
			await writeChunk(stream, "\uFEFF");
		}
		await writeChunk(stream, formatCsvRow(REPORT_CSV_HEADERS));

		for (let i = 0; i < options.rows; i++) {
			if (recentRows.length > 0 && rng() < options.duplicateRate) {
				const dupIdx = Math.floor(rng() * recentRows.length);
				const dupLine = recentRows[dupIdx];
				if (dupLine !== undefined) {
					await writeChunk(stream, dupLine);
					continue;
				}
			}

			if (remainingLinesInOrder <= 0) {
				orderSeq += 1;
				currentOrderId = `ORD-${orderSeq}`;
				currentOrderDate = formatDateDdMmYy(Math.floor(rng() * 180));
				remainingLinesInOrder = 1 + Math.floor(rng() * 3);
			}
			remainingLinesInOrder -= 1;

			const statusRoll = rng();
			const status =
				statusRoll < options.cancelledRate
					? statusRoll < options.cancelledRate / 2
						? "Cancelled"
						: "Canceled"
					: rng() < 0.1
						? "Pending"
						: "Shipped";

			const productName =
				PRODUCT_NAMES[Math.floor(rng() * PRODUCT_NAMES.length)] ??
				"Standard Product";
			const asin = `B0${String(10000000 + Math.floor(rng() * 89999999))}`;
			const quantity = 1 + Math.floor(rng() * 5);
			const priceCents = 500 + Math.floor(rng() * 19_500);
			const discountCents = rng() < 0.25 ? Math.floor(rng() * 1_500) : 0;
			const incentiveCents = rng() < 0.15 ? Math.floor(rng() * 800) : 0;
			const variantName =
				VARIANT_NAMES[Math.floor(rng() * VARIANT_NAMES.length)] ?? "Standard";
			const variantType =
				VARIANT_TYPES[Math.floor(rng() * VARIANT_TYPES.length)] ?? "Size";
			const sku =
				rng() < options.blankSkuRate
					? ""
					: (skuPool[Math.floor(rng() * skuPool.length)] ?? "SKU-00001");
			const fulfillmentRoll = rng();
			const fulfillment =
				fulfillmentRoll < 0.04
					? ""
					: (FULFILLMENT_POOL[Math.floor(rng() * 4)] ?? "FBA");

			const line = formatCsvRow([
				currentOrderId,
				currentOrderDate,
				`https://example.com/img/${i % 50}.jpg`,
				status,
				productName,
				asin,
				String(quantity),
				formatCentsDecimal(priceCents),
				formatCentsDecimal(discountCents),
				formatCentsDecimal(incentiveCents),
				variantName,
				variantType,
				sku,
				fulfillment,
			]);

			if (recentRows.length < 256) {
				recentRows.push(line);
			} else if (rng() < 0.1) {
				recentRows[Math.floor(rng() * recentRows.length)] = line;
			}

			await writeChunk(stream, line);
		}
	} finally {
		stream.end();
		await once(stream, "finish");
	}

	return { outputPath, rowsWritten: options.rows };
}

export function parseCliArgs(
	argv: readonly string[],
): GenerateReportCsvOptions {
	const map = new Map<string, string | boolean>();
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (!arg?.startsWith("--")) continue;
		const key = arg.slice(2);
		if (key === "bom") {
			map.set(key, true);
			continue;
		}
		const next = argv[i + 1];
		if (!next || next.startsWith("--")) {
			throw new Error(`Missing value for --${key}`);
		}
		map.set(key, next);
		i += 1;
	}

	const rows = Number(map.get("rows") ?? 100_000);
	const skus = Number(map.get("skus") ?? 2_000);
	const out = String(map.get("out") ?? "tmp/report-100k.csv");
	const seed = Number(map.get("seed") ?? 1);
	const blankSkuRate = Number(map.get("blank-sku-rate") ?? 0.01);
	const duplicateRate = Number(map.get("duplicate-rate") ?? 0.02);
	const cancelledRate = Number(map.get("cancelled-rate") ?? 0.05);
	const bom = map.get("bom") === true;

	return {
		rows,
		skus,
		out,
		seed,
		blankSkuRate,
		duplicateRate,
		cancelledRate,
		bom,
	};
}

async function main() {
	const options = parseCliArgs(process.argv.slice(2));
	const { outputPath, rowsWritten } = await generateReportCsv(options);
	console.log(`Generated ${rowsWritten} rows at ${outputPath}`);
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
	main().catch((err) => {
		console.error(err);
		process.exitCode = 1;
	});
}

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import type { ReportImportMapping } from "@workspace/shared";
import { Prisma } from "../generated/prisma/client";
import { logger } from "../lib/logger";
import { prisma } from "../lib/prisma";
import { generateUuidV7 } from "../lib/uuid";
import {
	enqueueReportImportFinalize,
	finalizeReportImport,
} from "../modules/reports/reports.finalize";
import { ingestReportCsvStream } from "../modules/reports/reports.ingest";
import { skipMissingSkus } from "../modules/reports/reports.missing-skus";
import {
	createReport,
	createReportImport,
} from "../modules/reports/reports.service";

if (process.env.NODE_ENV !== "development") {
	console.error(
		`Refusing to run bench-report-import: NODE_ENV must be "development" (got "${process.env.NODE_ENV ?? ""}")`,
	);
	process.exit(1);
}

const DEFAULT_MAPPING: ReportImportMapping = {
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
};

function parseArgs(argv: readonly string[]): {
	file: string;
	seedCatalog: number;
} {
	let file = "tmp/report-100k.csv";
	let seedCatalog = 0;

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--file" && argv[i + 1]) {
			file = argv[i + 1] ?? file;
			i += 1;
		} else if (arg === "--seed-catalog" && argv[i + 1]) {
			seedCatalog = Number(argv[i + 1]);
			i += 1;
		}
	}

	if (!Number.isInteger(seedCatalog) || seedCatalog < 0) {
		throw new RangeError("--seed-catalog must be a non-negative integer");
	}
	return { file, seedCatalog };
}

async function seedExistingCatalog(
	workspaceId: string,
	userId: string,
	count: number,
): Promise<void> {
	if (count <= 0) return;

	const brandId = generateUuidV7();
	const catId = generateUuidV7();
	const vtId = generateUuidV7();

	await prisma.brand.create({
		data: {
			id: brandId,
			workspaceId,
			name: "DEV-BENCH-Brand",
			nameKey: "dev-bench-brand",
			createdById: userId,
		},
	});
	await prisma.productCategory.create({
		data: {
			id: catId,
			workspaceId,
			name: "DEV-BENCH-Category",
			nameKey: "dev-bench-category",
			createdById: userId,
		},
	});
	await prisma.variantType.create({
		data: {
			id: vtId,
			workspaceId,
			name: "DEV-BENCH-Type",
			nameKey: "dev-bench-type",
			createdById: userId,
		},
	});

	const BATCH = 5_000;
	for (let offset = 0; offset < count; offset += BATCH) {
		const size = Math.min(BATCH, count - offset);
		const prodIds: string[] = [];
		const varIds: string[] = [];
		const prodNames: string[] = [];
		const asins: string[] = [];
		const skus: string[] = [];
		const skuKeys: string[] = [];

		for (let i = 0; i < size; i++) {
			const idx = offset + i + 1;
			prodIds.push(generateUuidV7());
			varIds.push(generateUuidV7());
			prodNames.push(`DEV-BENCH-Product-${idx}`);
			asins.push(`B0BENCH${String(idx).padStart(7, "0")}`);
			const sku = `DEV-BENCH-SKU-${idx}`;
			skus.push(sku);
			skuKeys.push(sku.toLowerCase());
		}

		await prisma.$executeRaw(
			Prisma.sql`
				INSERT INTO "product" (
					"id", "workspaceId", "brandId", "productCategoryId",
					"name", "upc", "asin", "salesChannel", "fulfillment",
					"links", "description", "createdById", "createdAt", "updatedAt"
				)
				SELECT
					t."id", ${workspaceId}::uuid, ${brandId}::uuid, ${catId}::uuid,
					t."name", NULL, t."asin", 'AMAZON'::"SalesChannel", 'FBA'::"FulfillmentType",
					ARRAY[]::text[], NULL, ${userId}::uuid, now(), now()
				FROM UNNEST(${prodIds}::uuid[], ${prodNames}::text[], ${asins}::text[]) AS t("id", "name", "asin")
			`,
		);

		await prisma.$executeRaw(
			Prisma.sql`
				INSERT INTO "variant" (
					"id", "productId", "workspaceId", "variantTypeId",
					"name", "sku", "skuKey", "position",
					"sellingPrice", "shippingCharged", "cogs", "prepAndLabel",
					"channelInbound", "shippingCost", "inboundWarehouse", "otherCosts",
					"createdAt", "updatedAt"
				)
				SELECT
					t."varId", t."prodId", ${workspaceId}::uuid, ${vtId}::uuid,
					'Default', t."sku", t."skuKey", 0,
					1999, 0, 500, 0, 0, 0, 0, 0,
					now(), now()
				FROM UNNEST(${varIds}::uuid[], ${prodIds}::uuid[], ${skus}::text[], ${skuKeys}::text[]) AS t("varId", "prodId", "sku", "skuKey")
			`,
		);
	}
}

async function runImportOnce(params: {
	label: string;
	filePath: string;
	userId: string;
	workspaceId: string;
}) {
	const report = await createReport(prisma, {
		userId: params.userId,
		workspaceId: params.workspaceId,
		input: {
			name: `Bench ${params.label}`,
			salesChannel: "AMAZON",
			dateFrom: "2026-12-01",
			dateTo: "2026-12-31",
		},
	});
	const imp = await createReportImport(prisma, {
		userId: params.userId,
		workspaceId: params.workspaceId,
		reportId: report.id,
		input: { mapping: DEFAULT_MAPPING },
	});

	const rssBeforeBytes = process.memoryUsage().rss;
	const tIng0 = performance.now();
	const ing = await ingestReportCsvStream(prisma, {
		userId: params.userId,
		workspaceId: params.workspaceId,
		reportId: report.id,
		importId: imp.id,
		stream: fs.createReadStream(params.filePath),
		contentType: "text/csv",
		contentLength: String(fs.statSync(params.filePath).size),
	});
	const ingestMs = Math.round(performance.now() - tIng0);
	const rssAfterBytes = process.memoryUsage().rss;

	if (ing.status === "NEEDS_SKUS") {
		await skipMissingSkus(prisma, {
			userId: params.userId,
			workspaceId: params.workspaceId,
			reportId: report.id,
			importId: imp.id,
		});
	}

	await enqueueReportImportFinalize(prisma, {
		userId: params.userId,
		workspaceId: params.workspaceId,
		reportId: report.id,
		importId: imp.id,
		enqueueJob: async () => {},
	});

	const phaseTimesMs: Record<string, number> = {};
	let lastPhase: string | null = null;
	let phaseT0 = performance.now();

	const tFin0 = performance.now();
	const fin = await finalizeReportImport(prisma, {
		importId: imp.id,
		onPhaseChange: (phase) => {
			const now = performance.now();
			if (lastPhase !== null) {
				phaseTimesMs[lastPhase] = Math.round(now - phaseT0);
			}
			lastPhase = phase;
			phaseT0 = now;
		},
	});
	const tFinEnd = performance.now();
	if (lastPhase !== null) {
		phaseTimesMs[lastPhase] = Math.round(tFinEnd - phaseT0);
	}
	const finalizeMs = Math.round(tFinEnd - tFin0);

	const totalMs = ingestMs + finalizeMs;
	const ingestRowsPerSec = Math.round(
		(ing.totalRows * 1000) / Math.max(1, ingestMs),
	);

	console.log(`\n=== ${params.label} ===`);
	console.log(
		JSON.stringify(
			{
				ingestMs,
				ingestRowsPerSec,
				finalizeMs,
				totalMs,
				rssBeforeMB: +(rssBeforeBytes / 1_048_576).toFixed(1),
				rssAfterMB: +(rssAfterBytes / 1_048_576).toFixed(1),
				phaseTimesMs,
				counters: {
					totalRows: fin?.totalRows,
					importedRows: fin?.importedRows,
					duplicateInFileRows: fin?.duplicateInFileRows,
					duplicateExistingRows: fin?.duplicateExistingRows,
					skippedRows: fin?.skippedRows,
					invalidRows: fin?.invalidRows,
					createdProducts: fin?.createdProducts,
					createdVariants: fin?.createdVariants,
					fulfillmentFallbackRows: fin?.fulfillmentFallbackRows,
					multiPriceSkus: fin?.multiPriceSkus,
				},
			},
			null,
			2,
		),
	);
}

async function main() {
	logger.level = "warn";
	const { file, seedCatalog } = parseArgs(process.argv.slice(2));
	const filePath = path.resolve(process.cwd(), file);
	if (!fs.existsSync(filePath)) {
		throw new Error(`Benchmark CSV not found: ${filePath}`);
	}

	const userId = generateUuidV7();
	const workspaceId = generateUuidV7();

	await prisma.user.create({
		data: {
			id: userId,
			name: "DEV-BENCH-User",
			email: `dev-bench-${userId}@example.com`,
			emailVerified: true,
		},
	});
	await prisma.profile.create({
		data: {
			userId,
			accountType: "INDIVIDUAL",
			firstName: "Dev",
			lastName: "Bench",
			jobRole: "founder",
			industry: "ecommerce",
		},
	});
	await prisma.workspace.create({
		data: {
			id: workspaceId,
			name: "DEV-BENCH-Workspace",
			createdById: userId,
			isPersonal: true,
		},
	});
	await prisma.workspaceMember.create({ data: { workspaceId, userId } });

	try {
		if (seedCatalog > 0) {
			const tSeed0 = performance.now();
			await seedExistingCatalog(workspaceId, userId, seedCatalog);
			console.log(
				`Seeded ${seedCatalog} existing products & variants in ${Math.round(performance.now() - tSeed0)} ms`,
			);
		}

		await runImportOnce({
			label: "Run 1 (fresh)",
			filePath,
			userId,
			workspaceId,
		});
		await runImportOnce({
			label: "Run 2 (duplicate)",
			filePath,
			userId,
			workspaceId,
		});

		const [productsInWs, variantsInWs, orderLinesInWs] = await Promise.all([
			prisma.product.count({ where: { workspaceId } }),
			prisma.variant.count({ where: { workspaceId } }),
			prisma.reportOrderLine.count({ where: { workspaceId } }),
		]);
		console.log("\n=== Workspace DB Totals Before Cleanup ===");
		console.log(JSON.stringify({ productsInWs, variantsInWs, orderLinesInWs }));
	} finally {
		await prisma.workspace.deleteMany({ where: { id: workspaceId } });
		await prisma.user.deleteMany({ where: { id: userId } });
		await prisma.$disconnect();
	}
}

main().catch((err) => {
	console.error(err);
	process.exitCode = 1;
});

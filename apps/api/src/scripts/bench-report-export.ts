import "dotenv/config";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { ReportImportMapping } from "@workspace/shared";
import { app } from "../app";
import { logger } from "../lib/logger";
import { prisma } from "../lib/prisma";
import { generateUuidV7 } from "../lib/uuid";
import { createExportTicket } from "../modules/reports/reports.export-tickets";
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
import { completeReport } from "../modules/reports/reports.summary";

if (process.env.NODE_ENV !== "development") {
	console.error(
		`Refusing to run bench-report-export: NODE_ENV must be "development" (got "${process.env.NODE_ENV ?? ""}")`,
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

async function measureDownload(
	port: number,
	token: string,
): Promise<{ ttfbMs: number; totalMs: number; bytes: number }> {
	const t0 = performance.now();
	return new Promise((resolve, reject) => {
		const req = http.get(
			`http://127.0.0.1:${port}/api/exports/download/${encodeURIComponent(token)}`,
			(res) => {
				if (res.statusCode !== 200) {
					reject(new Error(`Unexpected HTTP ${res.statusCode}`));
					res.resume();
					return;
				}
				let ttfbMs = 0;
				let bytes = 0;
				res.on("data", (chunk: Buffer) => {
					if (ttfbMs === 0) {
						ttfbMs = Math.round(performance.now() - t0);
					}
					bytes += chunk.length;
				});
				res.on("end", () => {
					resolve({
						ttfbMs,
						totalMs: Math.round(performance.now() - t0),
						bytes,
					});
				});
				res.on("error", reject);
			},
		);
		req.on("error", reject);
	});
}

async function main() {
	logger.level = "warn";
	const filePath = path.resolve(process.cwd(), "tmp/report-100k.csv");
	if (!fs.existsSync(filePath)) {
		throw new Error(`Benchmark CSV not found: ${filePath}`);
	}

	const userId = generateUuidV7();
	const workspaceId = generateUuidV7();

	await prisma.user.create({
		data: {
			id: userId,
			name: "DEV-BENCH-Export",
			email: `dev-bench-exp-${userId}@example.com`,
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
			name: "DEV-BENCH-Export-WS",
			createdById: userId,
			isPersonal: true,
		},
	});
	await prisma.workspaceMember.create({ data: { workspaceId, userId } });

	const server = http.createServer(app);
	await new Promise<void>((resolve) => server.listen(0, resolve));
	const port = (server.address() as { port: number }).port;

	try {
		const report = await createReport(prisma, {
			userId,
			workspaceId,
			input: {
				name: "DEV-BENCH-97k-Export",
				salesChannel: "AMAZON",
				dateFrom: "2026-10-01",
				dateTo: "2026-10-31",
			},
		});

		const imp = await createReportImport(prisma, {
			userId,
			workspaceId,
			reportId: report.id,
			input: { mapping: DEFAULT_MAPPING },
		});

		const stream = fs.createReadStream(filePath);
		const ing = await ingestReportCsvStream(prisma, {
			userId,
			workspaceId,
			reportId: report.id,
			importId: imp.id,
			contentType: "text/csv",
			contentLength: String(fs.statSync(filePath).size),
			stream,
		});
		if (ing.status === "NEEDS_SKUS") {
			await skipMissingSkus(prisma, {
				userId,
				workspaceId,
				reportId: report.id,
				importId: imp.id,
			});
		}
		await enqueueReportImportFinalize(prisma, {
			userId,
			workspaceId,
			reportId: report.id,
			importId: imp.id,
			enqueueJob: async () => {},
		});
		const finalized = await finalizeReportImport(prisma, {
			importId: imp.id,
		});
		await completeReport(prisma, {
			userId,
			workspaceId,
			reportId: report.id,
		});

		const rssBeforeCsvMB = +(process.memoryUsage().rss / 1_048_576).toFixed(1);
		const csvTicket = createExportTicket({
			userId,
			workspaceId,
			reportId: report.id,
			format: "csv",
		});
		const csvStats = await measureDownload(port, csvTicket.token);
		const rssAfterCsvMB = +(process.memoryUsage().rss / 1_048_576).toFixed(1);

		const pdfTicket = createExportTicket({
			userId,
			workspaceId,
			reportId: report.id,
			format: "pdf",
		});
		const pdfStats = await measureDownload(port, pdfTicket.token);
		const rssAfterPdfMB = +(process.memoryUsage().rss / 1_048_576).toFixed(1);

		console.log(
			JSON.stringify(
				{
					importedRows: finalized?.importedRows,
					csv: {
						...csvStats,
						rssBeforeMB: rssBeforeCsvMB,
						rssAfterMB: rssAfterCsvMB,
					},
					pdf: {
						...pdfStats,
						rssAfterMB: rssAfterPdfMB,
					},
				},
				null,
				2,
			),
		);
	} finally {
		await new Promise<void>((resolve) => server.close(() => resolve()));
		await prisma.workspace.deleteMany({ where: { id: workspaceId } });
		await prisma.user.deleteMany({ where: { id: userId } });
		await prisma.$disconnect();
	}
}

main().catch((err) => {
	console.error(err);
	process.exitCode = 1;
});

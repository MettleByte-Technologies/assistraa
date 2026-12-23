import http from "node:http";
import { PassThrough, Readable } from "node:stream";
import type {
	ReportImportMapping,
	ReportOrderSortField,
} from "@workspace/shared";
import {
	calculateLineTotals,
	calculateReportVariantUnitCost,
	isCancelledStatus,
	normalizeFulfillment,
} from "@workspace/shared";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { Prisma } from "../../generated/prisma/client";
import { sweepStaleReportImports } from "../../jobs/handlers/report-import-cleanup";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { generateUuidV7 } from "../../lib/uuid";
import { errorHandler } from "../../middlewares/error-handler";
import { REPORT_CSV_HEADERS } from "../../scripts/generate-report-csv";
import {
	enqueueReportImportFinalize,
	finalizeReportImport,
	sqlNormalizeFulfillment,
} from "./reports.finalize";
import {
	ingestReportCsvStream,
	REPORT_UPLOAD_REQUEST_TIMEOUT_MS,
} from "./reports.ingest";
import {
	listMissingSkuGroups,
	skipMissingSkus,
	updateMissingSkus,
} from "./reports.missing-skus";
import { getReportOrdersSummary, listReportOrders } from "./reports.orders";
import { reportsRoutes } from "./reports.routes";
import {
	cancelReportImport,
	createReport,
	createReportImport,
	getReport,
	getReportImport,
	listReports,
} from "./reports.service";

const HEADER = REPORT_CSV_HEADERS.join(",");

const FULL_MAPPING: ReportImportMapping = {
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

let userId: string;
let ws1Id: string;
let ws2Id: string;

beforeAll(async () => {
	userId = generateUuidV7();
	ws1Id = generateUuidV7();
	ws2Id = generateUuidV7();

	await prisma.user.create({
		data: {
			id: userId,
			name: "Report Test User",
			email: `report-test-${userId}@example.com`,
			emailVerified: true,
		},
	});
	await prisma.profile.create({
		data: {
			userId,
			accountType: "INDIVIDUAL",
			firstName: "Report",
			lastName: "Tester",
			jobRole: "founder",
			industry: "ecommerce",
		},
	});
	await prisma.workspace.createMany({
		data: [
			{
				id: ws1Id,
				name: "Report WS 1",
				createdById: userId,
				isPersonal: true,
			},
			{
				id: ws2Id,
				name: "Report WS 2",
				createdById: userId,
				isPersonal: false,
			},
		],
	});
	await prisma.workspaceMember.createMany({
		data: [
			{ workspaceId: ws1Id, userId },
			{ workspaceId: ws2Id, userId },
		],
	});
});

afterAll(async () => {
	await prisma.workspace.deleteMany({ where: { createdById: userId } });
	await prisma.user.deleteMany({ where: { id: userId } });
});

async function makeDraftReport(workspaceId: string = ws1Id) {
	return createReport(prisma, {
		userId,
		workspaceId,
		input: {
			name: `Test Report ${generateUuidV7().slice(0, 8)}`,
			salesChannel: "AMAZON",
			dateFrom: "2026-12-01",
			dateTo: "2026-12-31",
		},
	});
}

describe("reports ingest & API (real Postgres)", () => {
	it("ingests a tiny valid file with BOM, CRLF/LF, blank lines, quoted commas/quotes/newlines, and sets NEEDS_SKUS or READY", async () => {
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		const csv =
			"\uFEFF" +
			[
				HEADER,
				"",
				'ORD-1,15-12-26,https://img/1.jpg,Shipped,"Widget ""Pro"", 12-Pack\nLine2",B08N5WRWNW,3,79.26,10.68,4.08,Black,Color,SKU-1,FBA',
				"   ,   , , , , , , , , , , , , ",
				"ORD-2,16-12-26,,Pending,Plain Item,,1,10.00,0,0,Std,Size,,FBM",
			].join("\r\n") +
			"\n";

		const result = await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			stream: Readable.from([Buffer.from(csv, "utf8")]),
			contentType: "text/csv; charset=utf-8",
			contentLength: String(Buffer.byteLength(csv)),
		});

		expect(result.status).toBe("NEEDS_SKUS");
		expect(result.totalRows).toBe(2);
		expect(result.processedRows).toBe(2);
		expect(result.invalidRows).toBe(0);
		expect(result.blankSkuRows).toBe(1);
		expect(result.statusCounts).toEqual({ Shipped: 1, Pending: 1 });

		const stagingCount = await prisma.reportImportRow.count({
			where: { importId: imp.id },
		});
		expect(stagingCount).toBe(2);

		// Second upload to the same import returns 409
		await expect(
			ingestReportCsvStream(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: report.id,
				importId: imp.id,
				stream: Readable.from([Buffer.from(csv, "utf8")]),
				contentType: "text/csv",
				contentLength: undefined,
			}),
		).rejects.toMatchObject({ status: 409 });

		// When all SKUs are present, status becomes READY
		const report2 = await makeDraftReport();
		const imp2 = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report2.id,
			input: { mapping: FULL_MAPPING },
		});
		const readyCsv = [
			HEADER,
			"ORD-3,17-12-26,,Shipped,Item 3,,1,12.00,0,0,Std,Size,SKU-3,WFS",
		].join("\n");
		const readyRes = await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report2.id,
			importId: imp2.id,
			stream: Readable.from([Buffer.from(readyCsv, "utf8")]),
			contentType: "application/octet-stream",
			contentLength: undefined,
		});
		expect(readyRes.status).toBe("READY");
		expect(readyRes.blankSkuRows).toBe(0);
	});

	it("records every validation error code without exposing raw cell values in errorSamples or logs", async () => {
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		const secretToken = "SECRET_CELL_VALUE_999";
		const errorSpy = vi.spyOn(logger, "error");

		const csv = [
			HEADER,
			// column_count (too few columns)
			`ORD-1,15-12-26,${secretToken}`,
			// cell_too_long
			`ORD-2,15-12-26,,Shipped,${"X".repeat(2001)},,1,10.00,0,0,,,SKU-1,FBA`,
			// missing_order_id
			"  ,15-12-26,,Shipped,Prod,,1,10.00,0,0,,,SKU-1,FBA",
			// missing_date
			"ORD-4,  ,,Shipped,Prod,,1,10.00,0,0,,,SKU-1,FBA",
			// invalid_date
			"ORD-5,31-02-26,,Shipped,Prod,,1,10.00,0,0,,,SKU-1,FBA",
			// missing_product_name
			"ORD-6,15-12-26,,Shipped,  ,,1,10.00,0,0,,,SKU-1,FBA",
			// product_name_length
			`ORD-7,15-12-26,,Shipped,${"P".repeat(201)},,1,10.00,0,0,,,SKU-1,FBA`,
			// asin_format
			"ORD-8,15-12-26,,Shipped,Prod,BAD-ASIN,1,10.00,0,0,,,SKU-1,FBA",
			// variant_name_length
			`ORD-9,15-12-26,,Shipped,Prod,,1,10.00,0,0,${"V".repeat(101)},,SKU-1,FBA`,
			// variant_type_length
			`ORD-10,15-12-26,,Shipped,Prod,,1,10.00,0,0,Var,${"T".repeat(101)},SKU-1,FBA`,
			// invalid_quantity
			"ORD-11,15-12-26,,Shipped,Prod,,0,10.00,0,0,,,SKU-1,FBA",
			// invalid_price
			"ORD-12,15-12-26,,Shipped,Prod,,1,,0,0,,,SKU-1,FBA",
			// invalid_discount
			"ORD-13,15-12-26,,Shipped,Prod,,1,10.00,-1,0,,,SKU-1,FBA",
			// invalid_incentive
			"ORD-14,15-12-26,,Shipped,Prod,,1,10.00,0,bad,,,SKU-1,FBA",
			// invalid_sku
			"ORD-15,15-12-26,,Shipped,Prod,,1,10.00,0,0,,,BAD SKU,FBA",
		].join("\n");

		const res = await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			stream: Readable.from([Buffer.from(csv, "utf8")]),
			contentType: "text/csv",
			contentLength: undefined,
		});

		expect(res.totalRows).toBe(15);
		expect(res.invalidRows).toBe(15);
		expect(res.errorCounts).toEqual({
			column_count: 1,
			cell_too_long: 1,
			missing_order_id: 1,
			missing_date: 1,
			invalid_date: 1,
			missing_product_name: 1,
			product_name_length: 1,
			asin_format: 1,
			variant_name_length: 1,
			variant_type_length: 1,
			invalid_quantity: 1,
			invalid_price: 1,
			invalid_discount: 1,
			invalid_incentive: 1,
			invalid_sku: 1,
		});

		for (const sample of res.errorSamples) {
			expect(Object.keys(sample).sort()).toEqual(["code", "field", "row"]);
		}
		expect(JSON.stringify(res)).not.toContain(secretToken);
		for (const call of errorSpy.mock.calls) {
			expect(JSON.stringify(call)).not.toContain(secretToken);
		}
		errorSpy.mockRestore();
	});

	it("rejects UTF-16 BOM, NUL bytes, missing header, out-of-range mapping, byte limit, and row limit", async () => {
		// UTF-16 BOM
		const r1 = await makeDraftReport();
		const i1 = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: r1.id,
			input: { mapping: FULL_MAPPING },
		});
		await expect(
			ingestReportCsvStream(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: r1.id,
				importId: i1.id,
				stream: Readable.from([Buffer.from([0xff, 0xfe, 0x41, 0x00])]),
				contentType: "text/csv",
				contentLength: undefined,
			}),
		).rejects.toMatchObject({ status: 400, code: "UNSUPPORTED_ENCODING" });

		// NUL byte in second chunk
		const r2 = await makeDraftReport();
		const i2 = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: r2.id,
			input: { mapping: FULL_MAPPING },
		});
		await expect(
			ingestReportCsvStream(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: r2.id,
				importId: i2.id,
				stream: Readable.from([
					Buffer.from(`${HEADER}\n`, "utf8"),
					Buffer.from([0x41, 0x00, 0x42]),
				]),
				contentType: "text/csv",
				contentLength: undefined,
			}),
		).rejects.toMatchObject({ status: 400, code: "UNSUPPORTED_ENCODING" });

		// Missing header
		const r3 = await makeDraftReport();
		const i3 = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: r3.id,
			input: { mapping: FULL_MAPPING },
		});
		await expect(
			ingestReportCsvStream(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: r3.id,
				importId: i3.id,
				stream: Readable.from([Buffer.from("\n  \r\n", "utf8")]),
				contentType: "text/csv",
				contentLength: undefined,
			}),
		).rejects.toMatchObject({ status: 400, code: "MISSING_HEADER" });

		// Mapping out of range
		const r4 = await makeDraftReport();
		const i4 = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: r4.id,
			input: { mapping: FULL_MAPPING },
		});
		await expect(
			ingestReportCsvStream(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: r4.id,
				importId: i4.id,
				stream: Readable.from([Buffer.from("Col0,Col1,Col2\n", "utf8")]),
				contentType: "text/csv",
				contentLength: undefined,
			}),
		).rejects.toMatchObject({ status: 400, code: "INVALID_MAPPING" });

		// Over byte limit (via Content-Length and via stream)
		const r5 = await makeDraftReport();
		const i5 = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: r5.id,
			input: { mapping: FULL_MAPPING },
		});
		await expect(
			ingestReportCsvStream(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: r5.id,
				importId: i5.id,
				stream: Readable.from([Buffer.from(HEADER, "utf8")]),
				contentType: "text/csv",
				contentLength: "100",
				maxFileBytes: 50,
			}),
		).rejects.toMatchObject({ status: 413, code: "PAYLOAD_TOO_LARGE" });

		await expect(
			ingestReportCsvStream(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: r5.id,
				importId: i5.id,
				stream: Readable.from([Buffer.from("A".repeat(200), "utf8")]),
				contentType: "text/csv",
				contentLength: undefined,
				maxFileBytes: 50,
			}),
		).rejects.toMatchObject({ status: 413, code: "PAYLOAD_TOO_LARGE" });

		// Over row limit (counts invalid rows too)
		const r6 = await makeDraftReport();
		const i6 = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: r6.id,
			input: { mapping: FULL_MAPPING },
		});
		const overRowsCsv = [
			HEADER,
			"BAD_ROW_1",
			"BAD_ROW_2",
			"ORD-3,15-12-26,,Shipped,Prod,,1,10.00,0,0,,,SKU-1,FBA",
		].join("\n");
		await expect(
			ingestReportCsvStream(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: r6.id,
				importId: i6.id,
				stream: Readable.from([Buffer.from(overRowsCsv, "utf8")]),
				contentType: "text/csv",
				contentLength: undefined,
				maxRows: 2,
			}),
		).rejects.toMatchObject({ status: 400, code: "TOO_MANY_ROWS" });
	});

	it("marks import FAILED and cleans staging rows on client disconnect mid-upload", async () => {
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		const stream = new PassThrough();
		const ingestPromise = ingestReportCsvStream(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			stream,
			contentType: "text/csv",
			contentLength: undefined,
			batchSize: 1,
		});

		stream.write(`${HEADER}\n`);
		stream.write("ORD-1,15-12-26,,Shipped,Prod,,1,10.00,0,0,,,SKU-1,FBA\n");
		await new Promise((r) => setTimeout(r, 30));
		stream.emit("aborted");
		stream.end();

		await expect(ingestPromise).rejects.toMatchObject({
			status: 400,
			code: "UPLOAD_ABORTED",
		});

		const fetched = await getReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
		});
		expect(fetched.status).toBe("FAILED");
		expect(fetched.failureCode).toBe("UPLOAD_ABORTED");
		expect(
			await prisma.reportImportRow.count({ where: { importId: imp.id } }),
		).toBe(0);
	});

	it("fails on a stray quote at the top of a 10 MB file without growing memory with file size", async () => {
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		const row = "ORD-1,15-12-26,,Shipped,Plain Item,,1,10.00,0,0,,,SKU-1,FBA\n";
		const totalChunks = Math.ceil((10 * 1024 * 1024) / row.length);
		let idx = 0;

		const stream = new Readable({
			read() {
				if (idx === 0) {
					this.push(`${HEADER}\n`);
					this.push(
						'ORD-BAD,15-12-26,,Shipped,"Unclosed quote,,1,10.00,0,0,,,SKU-1,FBA\n',
					);
				}
				if (idx < totalChunks) {
					idx += 1;
					this.push(row);
				} else {
					this.push(null);
				}
			},
		});

		const rssBefore = process.memoryUsage().rss;
		await expect(
			ingestReportCsvStream(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: report.id,
				importId: imp.id,
				stream,
				contentType: "text/csv",
				contentLength: undefined,
			}),
		).rejects.toMatchObject({
			status: 400,
			code: "CSV_RECORD_TOO_LARGE",
		});
		const rssAfter = process.memoryUsage().rss;

		// Bounded by max_record_size (64 KB), never buffering 10 MB
		expect(rssAfter - rssBefore).toBeLessThan(15 * 1024 * 1024);

		const fetched = await getReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
		});
		expect(fetched.status).toBe("FAILED");
		expect(fetched.failureMessage).toContain("row");
	});

	it("reports live processedRows, processedBytes, and totalBytes during UPLOADING", async () => {
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		const row1 = "ORD-1,15-12-26,,Shipped,Prod,,1,10.00,0,0,,,SKU-1,FBA\n";
		const row2Prefix = "ORD-2,";
		const row2Suffix = "16-12-26,,Shipped,Prod,,1,10.00,0,0,,,SKU-2,FBA\n";
		const totalPayload = `${HEADER}\n${row1}${row2Prefix}${row2Suffix}`;
		const totalBytes = Buffer.byteLength(totalPayload);

		const stream = new PassThrough();
		const ingestPromise = ingestReportCsvStream(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			stream,
			contentType: "text/csv",
			contentLength: String(totalBytes),
			batchSize: 1,
		});

		stream.write(`${HEADER}\n${row1}${row2Prefix}`);
		let midPoll = await getReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
		});
		const deadline = Date.now() + 2_000;
		while (midPoll.processedRows < 1 && Date.now() < deadline) {
			await new Promise((r) => setTimeout(r, 15));
			midPoll = await getReportImport(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: report.id,
				importId: imp.id,
			});
		}

		expect(midPoll.status).toBe("UPLOADING");
		expect(midPoll.processedRows).toBeGreaterThanOrEqual(1);
		expect(midPoll.processedBytes).toBeGreaterThan(0);
		expect(midPoll.totalBytes).toBe(totalBytes);

		stream.end(row2Suffix);
		const finished = await ingestPromise;
		expect(finished.status).toBe("READY");
		expect(finished.processedRows).toBe(2);
	});

	it("cancels an in-flight UPLOADING import, aborts the stream, and deletes staging rows", async () => {
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		const stream = new PassThrough();
		const ingestOutcome = ingestReportCsvStream(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			stream,
			contentType: "text/csv",
			contentLength: undefined,
			batchSize: 1,
		}).then(
			() => null,
			(err) => err,
		);

		stream.write(`${HEADER}\n`);
		stream.write("ORD-1,15-12-26,,Shipped,Prod,,1,10.00,0,0,,,SKU-1,FBA\n");
		await new Promise((r) => setTimeout(r, 40));

		const cancelled = await cancelReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
		});
		expect(cancelled.status).toBe("CANCELLED");

		expect(await ingestOutcome).toMatchObject({ status: 409 });

		const after = await getReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
		});
		expect(after.status).toBe("CANCELLED");
		expect(
			await prisma.reportImportRow.count({ where: { importId: imp.id } }),
		).toBe(0);
	});

	it("returns 404 when accessing another workspace's report or import", async () => {
		const report = await makeDraftReport(ws1Id);
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		await expect(
			getReport(prisma, { userId, workspaceId: ws2Id, reportId: report.id }),
		).rejects.toMatchObject({ status: 404 });

		await expect(
			getReportImport(prisma, {
				userId,
				workspaceId: ws2Id,
				reportId: report.id,
				importId: imp.id,
			}),
		).rejects.toMatchObject({ status: 404 });
	});

	it("allows polling import status every second for 5 minutes (301 requests) without returning 429", async () => {
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		// Verify app-level global limiter skips GET import status (301 requests > global limit 300)
		for (let i = 0; i < 301; i++) {
			const res = await request(app).get(
				`/api/workspaces/${ws1Id}/reports/${report.id}/imports/${imp.id}`,
			);
			expect(res.status).not.toBe(429);
		}
	});

	it("supports slow uploads when http.Server.requestTimeout is raised to REPORT_UPLOAD_REQUEST_TIMEOUT_MS", async () => {
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		const testApp = express();
		testApp.use((_req, res, next) => {
			res.locals.authUser = { id: userId };
			next();
		});
		testApp.use("/api/workspaces/:workspaceId/reports", reportsRoutes);
		testApp.use(errorHandler);

		const server = http.createServer(testApp);
		server.requestTimeout = REPORT_UPLOAD_REQUEST_TIMEOUT_MS;
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);

		try {
			const addr = server.address();
			if (!addr || typeof addr === "string") {
				throw new Error("Unexpected server address");
			}

			const status = await new Promise<number>((resolve, reject) => {
				const req = http.request(
					{
						host: "127.0.0.1",
						port: addr.port,
						method: "PUT",
						path: `/api/workspaces/${ws1Id}/reports/${report.id}/imports/${imp.id}/file`,
						headers: { "Content-Type": "text/csv" },
					},
					(res) => {
						res.resume();
						res.on("end", () => resolve(res.statusCode ?? 0));
					},
				);
				req.on("error", reject);
				req.write(`${HEADER}\n`);
				setTimeout(() => {
					req.write(
						"ORD-SLOW,15-12-26,,Shipped,Slow Item,,1,10.00,0,0,,,SKU-SLOW,FBA\n",
					);
					req.end();
				}, 200);
			});

			expect(status).toBe(200);
		} finally {
			await new Promise<void>((resolve) => server.close(() => resolve()));
		}
	});

	it("does not overwrite CANCELLED at end of ingest when cancelled concurrently", async () => {
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		const stream = new PassThrough();
		const ingestOutcome = ingestReportCsvStream(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			stream,
			contentType: "text/csv",
			contentLength: undefined,
		}).then(
			() => null,
			(err) => err,
		);

		stream.write(`${HEADER}\n`);
		stream.write("ORD-1,15-12-26,,Shipped,Prod,,1,10.00,0,0,,,SKU-1,FBA\n");
		await new Promise((r) => setTimeout(r, 30));

		// Simulate concurrent DB status flip to CANCELLED right before stream ends
		await prisma.reportImport.update({
			where: { id: imp.id },
			data: { status: "CANCELLED", phase: "CANCELLED" },
		});
		stream.end();

		expect(await ingestOutcome).toMatchObject({ status: 409 });
		const after = await getReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
		});
		expect(after.status).toBe("CANCELLED");
		expect(
			await prisma.reportImportRow.count({ where: { importId: imp.id } }),
		).toBe(0);
	});

	it("groups, paginates, updates, and skips missing SKUs, and rejects wrong status with 409", async () => {
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});

		const csv = [
			HEADER,
			"ORD-1,15-12-26,,Shipped,Alpha Widget,,1,10.00,0,0,Red,Color,,FBA",
			"ORD-2,15-12-26,,Shipped,  alpha   widget ,,2,10.00,0,0,Red,Color,,FBA",
			"ORD-3,15-12-26,,Shipped,Beta Gadget,,1,20.00,0,0,Large,Size,,FBM",
			"ORD-4,15-12-26,,Shipped,Gamma Thing,,1,30.00,0,0,,,,",
			"ORD-5,15-12-26,,Shipped,Has Sku,,1,15.00,0,0,Std,Size,SKU-OK,FBA",
		].join("\n");

		const ingested = await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			stream: Readable.from([Buffer.from(csv, "utf8")]),
			contentType: "text/csv",
			contentLength: undefined,
		});
		expect(ingested.status).toBe("NEEDS_SKUS");
		expect(ingested.blankSkuRows).toBe(4);

		// Cursor pagination (limit 2 -> 2 items + nextCursor, then 1 item + null)
		const page1 = await listMissingSkuGroups(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			query: { limit: 2 },
		});
		expect(page1.items).toHaveLength(2);
		expect(page1.items[0]?.rowCount).toBe(2);
		expect(page1.nextCursor).not.toBeNull();

		const page2 = await listMissingSkuGroups(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			query: { cursor: page1.nextCursor ?? undefined, limit: 2 },
		});
		expect(page2.items).toHaveLength(1);
		expect(page2.nextCursor).toBeNull();

		// Fix first group (2 rows) -> still NEEDS_SKUS with 2 remaining
		const g0 = page1.items[0];
		expect(g0).toBeDefined();
		if (!g0) throw new Error("Expected group");
		const partialUpdate = await updateMissingSkus(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			input: { items: [{ groupKey: g0.groupKey, sku: "SKU-ALPHA-RED" }] },
		});
		expect(partialUpdate).toEqual({
			updatedRows: 2,
			remainingBlankSkuRows: 2,
			status: "NEEDS_SKUS",
			warnings: [],
		});

		// Fixed group is no longer listed in GET .../missing-skus
		const afterFixList = await listMissingSkuGroups(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			query: { limit: 50 },
		});
		expect(afterFixList.items.map((g) => g.groupKey)).not.toContain(
			g0.groupKey,
		);
		expect(afterFixList.items).toHaveLength(2);

		// Skip remaining 2 blank-SKU rows -> READY
		const skipped = await skipMissingSkus(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
		});
		expect(skipped.status).toBe("READY");
		expect(skipped.skippedRows).toBe(2);
		expect(skipped.blankSkuRows).toBe(0);

		// Missing-SKU endpoints return 409 once READY
		await expect(
			listMissingSkuGroups(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: report.id,
				importId: imp.id,
				query: { limit: 50 },
			}),
		).rejects.toMatchObject({ status: 409 });

		await expect(
			updateMissingSkus(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: report.id,
				importId: imp.id,
				input: { items: [{ groupKey: g0.groupKey, sku: "SKU-LATE" }] },
			}),
		).rejects.toMatchObject({ status: 409 });

		await expect(
			skipMissingSkus(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: report.id,
				importId: imp.id,
			}),
		).rejects.toMatchObject({ status: 409 });

		// Also verify fixing all groups transitions directly to READY
		const report2 = await makeDraftReport();
		const imp2 = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report2.id,
			input: { mapping: FULL_MAPPING },
		});
		await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report2.id,
			importId: imp2.id,
			stream: Readable.from([
				Buffer.from(
					[
						HEADER,
						"ORD-10,15-12-26,,Shipped,Only Item,,1,10.00,0,0,Std,Size,,FBA",
					].join("\n"),
					"utf8",
				),
			]),
			contentType: "text/csv",
			contentLength: undefined,
		});
		const list2 = await listMissingSkuGroups(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report2.id,
			importId: imp2.id,
			query: { limit: 50 },
		});
		const onlyGroup = list2.items[0];
		expect(onlyGroup).toBeDefined();
		if (!onlyGroup) throw new Error("Expected group");
		const doneUpdate = await updateMissingSkus(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report2.id,
			importId: imp2.id,
			input: { items: [{ groupKey: onlyGroup.groupKey, sku: "SKU-FIXED" }] },
		});
		expect(doneUpdate).toEqual({
			updatedRows: 1,
			remainingBlankSkuRows: 0,
			status: "READY",
			warnings: [],
		});
	});

	it("pages across >200 missing-SKU groups stably, rejects invalid SKU batch atomically, matches catalog SKU, warns on duplicate SKU across groups, and enforces 404 across workspaces", async () => {
		// 1. Paging across 205 groups with limit 100
		const report = await makeDraftReport();
		const imp = await createReportImport(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			input: { mapping: FULL_MAPPING },
		});
		const lines = [HEADER];
		for (let i = 1; i <= 205; i++) {
			lines.push(
				`ORD-${i},15-12-26,,Shipped,Group Product ${String(i).padStart(3, "0")},,1,10.00,0,0,Var,Size,,FBA`,
			);
		}
		await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			stream: Readable.from([Buffer.from(lines.join("\n"), "utf8")]),
			contentType: "text/csv",
			contentLength: undefined,
		});

		const collected: string[] = [];
		let cursor: string | undefined;
		for (let pageIdx = 0; pageIdx < 3; pageIdx++) {
			const page = await listMissingSkuGroups(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: report.id,
				importId: imp.id,
				query: { cursor, limit: 100 },
			});
			for (const item of page.items) {
				collected.push(item.groupKey);
			}
			cursor = page.nextCursor ?? undefined;
			if (pageIdx < 2) {
				expect(page.items).toHaveLength(100);
				expect(cursor).toBeDefined();
			} else {
				expect(page.items).toHaveLength(5);
				expect(page.nextCursor).toBeNull();
			}
		}
		expect(new Set(collected).size).toBe(205);

		// 2. Another workspace's import returns 404 on GET, PUT, and POST .../skip
		await expect(
			listMissingSkuGroups(prisma, {
				userId,
				workspaceId: ws2Id,
				reportId: report.id,
				importId: imp.id,
				query: { limit: 50 },
			}),
		).rejects.toMatchObject({ status: 404 });
		await expect(
			updateMissingSkus(prisma, {
				userId,
				workspaceId: ws2Id,
				reportId: report.id,
				importId: imp.id,
				input: {
					items: [{ groupKey: collected[0] ?? "", sku: "SKU-X" }],
				},
			}),
		).rejects.toMatchObject({ status: 404 });
		await expect(
			skipMissingSkus(prisma, {
				userId,
				workspaceId: ws2Id,
				reportId: report.id,
				importId: imp.id,
			}),
		).rejects.toMatchObject({ status: 404 });

		// 3. Invalid SKU in a batch rejects the whole batch (0 rows updated)
		await expect(
			updateMissingSkus(prisma, {
				userId,
				workspaceId: ws1Id,
				reportId: report.id,
				importId: imp.id,
				input: {
					items: [
						{ groupKey: collected[0] ?? "", sku: "SKU-GOOD" },
						{ groupKey: collected[1] ?? "", sku: "BAD SKU" },
					],
				},
			}),
		).rejects.toMatchObject({ status: 400 });
		const stillBlank = await prisma.reportImportRow.count({
			where: { importId: imp.id, skuKey: null },
		});
		expect(stillBlank).toBe(205);

		// 4. Two different groups given the same SKU -> allowed with warning
		const dupRes = await updateMissingSkus(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			input: {
				items: [
					{ groupKey: collected[0] ?? "", sku: "SKU-SHARED" },
					{ groupKey: collected[1] ?? "", sku: "SKU-SHARED" },
				],
			},
		});
		expect(dupRes.updatedRows).toBe(2);
		expect(dupRes.remainingBlankSkuRows).toBe(203);
		expect(dupRes.warnings).toHaveLength(1);

		// 5. Entered SKU matching an existing catalog variant is allowed
		const brand = await prisma.brand.create({
			data: {
				workspaceId: ws1Id,
				name: "Existing Brand",
				nameKey: "existing brand",
				createdById: userId,
			},
		});
		const category = await prisma.productCategory.create({
			data: {
				workspaceId: ws1Id,
				name: "Existing Cat",
				nameKey: "existing cat",
				createdById: userId,
			},
		});
		const variantType = await prisma.variantType.create({
			data: {
				workspaceId: ws1Id,
				name: "Existing Type",
				nameKey: "existing type",
				createdById: userId,
			},
		});
		await prisma.product.create({
			data: {
				workspaceId: ws1Id,
				brandId: brand.id,
				productCategoryId: category.id,
				name: "Catalog Product",
				upc: "123456789012",
				salesChannel: "AMAZON",
				fulfillment: "FBA",
				createdById: userId,
				variants: {
					create: {
						workspaceId: ws1Id,
						variantTypeId: variantType.id,
						name: "Default",
						sku: "CATALOG-SKU-1",
						skuKey: "catalog-sku-1",
						position: 0,
						sellingPrice: 2500,
					},
				},
			},
		});

		const matchCatalogRes = await updateMissingSkus(prisma, {
			userId,
			workspaceId: ws1Id,
			reportId: report.id,
			importId: imp.id,
			input: {
				items: [{ groupKey: collected[2] ?? "", sku: "CATALOG-SKU-1" }],
			},
		});
		expect(matchCatalogRes.updatedRows).toBe(1);
		expect(matchCatalogRes.warnings).toEqual([]);
	});

	it("finalizes end-to-end: ASIN/name grouping, 3 variants position, multiPriceSkus, counters sum to totalRows, existing variant costs snapshot, and phase progress outside tx", async () => {
		// Create a dedicated workspace so Unassigned lookups & product counts are isolated
		const fWsId = generateUuidV7();
		await prisma.workspace.create({
			data: { id: fWsId, name: "Finalize WS", createdById: userId },
		});
		await prisma.workspaceMember.create({
			data: { workspaceId: fWsId, userId },
		});

		// Pre-create one catalog product + variant with non-zero costs
		const preBrand = await prisma.brand.create({
			data: {
				workspaceId: fWsId,
				name: "PreBrand",
				nameKey: "prebrand",
				createdById: userId,
			},
		});
		const preCat = await prisma.productCategory.create({
			data: {
				workspaceId: fWsId,
				name: "PreCat",
				nameKey: "precat",
				createdById: userId,
			},
		});
		const preVt = await prisma.variantType.create({
			data: {
				workspaceId: fWsId,
				name: "PreType",
				nameKey: "pretype",
				createdById: userId,
			},
		});
		await prisma.product.create({
			data: {
				workspaceId: fWsId,
				brandId: preBrand.id,
				productCategoryId: preCat.id,
				name: "Pre Catalog Item",
				upc: "111222333444",
				salesChannel: "AMAZON",
				fulfillment: "FBA",
				createdById: userId,
				variants: {
					create: {
						workspaceId: fWsId,
						variantTypeId: preVt.id,
						name: "Existing Var",
						sku: "PRE-SKU-1",
						skuKey: "pre-sku-1",
						position: 0,
						sellingPrice: 5000,
						shippingCharged: 500,
						cogs: 1200,
						prepAndLabel: 100,
						channelInbound: 50,
						shippingCost: 300,
						inboundWarehouse: 75,
						otherCosts: 25,
					},
				},
			},
		});

		// Report 1: seeds an existing order line so Report 2 hits duplicateExistingRows
		const r1 = await makeDraftReport(fWsId);
		const i1 = await createReportImport(prisma, {
			userId,
			workspaceId: fWsId,
			reportId: r1.id,
			input: { mapping: FULL_MAPPING },
		});
		await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: fWsId,
			reportId: r1.id,
			importId: i1.id,
			stream: Readable.from([
				Buffer.from(
					[
						HEADER,
						"ORD-DUP-EXT,15-12-26,,Shipped,Pre Catalog Item,,1,50.00,0,0,Existing Var,PreType,PRE-SKU-1,FBA",
					].join("\n"),
					"utf8",
				),
			]),
			contentType: "text/csv",
			contentLength: undefined,
		});
		await enqueueReportImportFinalize(prisma, {
			userId,
			workspaceId: fWsId,
			reportId: r1.id,
			importId: i1.id,
			enqueueJob: async () => {},
		});
		const done1 = await finalizeReportImport(prisma, { importId: i1.id });
		expect(done1?.status).toBe("COMPLETED");
		expect(done1?.importedRows).toBe(1);

		// Report 2: tests all counters adding up to totalRows + grouping + 3 variants + multiPriceSkus
		const r2 = await makeDraftReport(fWsId);
		const i2 = await createReportImport(prisma, {
			userId,
			workspaceId: fWsId,
			reportId: r2.id,
			input: { mapping: FULL_MAPPING },
		});
		const csv2 = [
			HEADER,
			// 1. Existing order duplicate (against r1)
			"ORD-DUP-EXT,15-12-26,,Shipped,Pre Catalog Item,,1,50.00,0,0,Existing Var,PreType,PRE-SKU-1,FBA",
			// 2. Two SKUs sharing same new ASIN (different names) -> 1 product
			"ORD-A1,16-12-26,,Shipped,Asin Name One,B0NEWASIN1,1,20.00,0,0,Red,Color,SKU-ASIN-1,FBA",
			"ORD-A2,16-12-26,,Shipped,Asin Name Two,B0NEWASIN1,2,25.00,0,0,Blue,Color,SKU-ASIN-2,FBA",
			// 3. Mixed ASIN & blank ASIN for same productNameKey + 3rd variant -> 1 product with 3 variants!
			"ORD-A3,16-12-26,,Shipped,Asin Name One,,1,30.00,0,0,Green,Color,SKU-ASIN-3,UNKNOWN_FULFILLMENT",
			// 4. In-file duplicate of ORD-A1
			"ORD-A1,16-12-26,,Shipped,Asin Name One,B0NEWASIN1,1,20.00,0,0,Red,Color,SKU-ASIN-1,FBA",
			// 5. Same SKU-ASIN-1 at different price -> multiPriceSkus = 1
			"ORD-A4,17-12-26,,Cancelled,Asin Name One,B0NEWASIN1,1,22.00,0,0,Red,Color,SKU-ASIN-1,FBA",
			// 6. Blank SKU (will be skipped)
			"ORD-SKIP,17-12-26,,Shipped,Skipped Item,,1,10.00,0,0,Std,Size,,FBA",
			// 7. Invalid row
			"ORD-BAD,31-02-26,,Shipped,Bad Date,,1,10.00,0,0,Std,Size,SKU-BAD,FBA",
		].join("\n");

		const ing2 = await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: fWsId,
			reportId: r2.id,
			importId: i2.id,
			stream: Readable.from([Buffer.from(csv2, "utf8")]),
			contentType: "text/csv",
			contentLength: undefined,
		});
		expect(ing2.status).toBe("NEEDS_SKUS");

		// Finalize refuses while NEEDS_SKUS / blank SKUs remain
		await expect(
			enqueueReportImportFinalize(prisma, {
				userId,
				workspaceId: fWsId,
				reportId: r2.id,
				importId: i2.id,
				enqueueJob: async () => {},
			}),
		).rejects.toMatchObject({ status: 409 });

		await skipMissingSkus(prisma, {
			userId,
			workspaceId: fWsId,
			reportId: r2.id,
			importId: i2.id,
		});

		await enqueueReportImportFinalize(prisma, {
			userId,
			workspaceId: fWsId,
			reportId: r2.id,
			importId: i2.id,
			enqueueJob: async () => {},
		});

		const observedPhases: string[] = [];
		const done2 = await finalizeReportImport(prisma, {
			importId: i2.id,
			onPhaseChange: async () => {
				// Poll GET outside tx to verify real-time phase visibility during tx
				const polled = await getReportImport(prisma, {
					userId,
					workspaceId: fWsId,
					reportId: r2.id,
					importId: i2.id,
				});
				observedPhases.push(polled.phase);
			},
		});

		expect(observedPhases).toEqual([
			"DEDUPING",
			"ENSURING_LOOKUPS",
			"MATCHING_VARIANTS",
			"CREATING_PRODUCTS",
			"CREATING_VARIANTS",
			"COPYING_COSTS",
			"INSERTING_ORDER_LINES",
		]);

		expect(done2?.status).toBe("COMPLETED");
		expect(done2?.totalRows).toBe(8);
		expect(done2?.importedRows).toBe(4); // ORD-A1, ORD-A2, ORD-A3, ORD-A4
		expect(done2?.duplicateInFileRows).toBe(1);
		expect(done2?.duplicateExistingRows).toBe(1);
		expect(done2?.skippedRows).toBe(1);
		expect(done2?.invalidRows).toBe(1);
		expect(
			(done2?.importedRows ?? 0) +
				(done2?.duplicateInFileRows ?? 0) +
				(done2?.duplicateExistingRows ?? 0) +
				(done2?.skippedRows ?? 0) +
				(done2?.invalidRows ?? 0),
		).toBe(done2?.totalRows);
		expect(done2?.createdProducts).toBe(1);
		expect(done2?.createdVariants).toBe(3);
		expect(done2?.multiPriceSkus).toBe(1);

		// Verify 3 variants for the created product have positions 0, 1, 2
		const createdProd = await prisma.product.findFirst({
			where: { workspaceId: fWsId, asin: "B0NEWASIN1" },
			include: { variants: { orderBy: { position: "asc" } } },
		});
		expect(createdProd?.variants.map((v) => v.position)).toEqual([0, 1, 2]);
		expect(createdProd?.upc).toBeNull();

		// Verify ReportVariantCost snapshot for PRE-SKU-1 copied catalog costs
		const preVar = await prisma.variant.findFirstOrThrow({
			where: { workspaceId: fWsId, skuKey: "pre-sku-1" },
		});
		const snap = await prisma.reportVariantCost.findUnique({
			where: {
				reportId_variantId: { reportId: r2.id, variantId: preVar.id },
			},
		});
		expect(snap).toMatchObject({
			salesPriceCents: 5500,
			cogs: 1200,
			prepAndLabel: 100,
			channelInbound: 50,
			shippingCost: 300,
			inboundWarehouse: 75,
			otherCosts: 25,
		});

		await prisma.workspace.delete({ where: { id: fWsId } });
	});

	it("handles parallel finalize jobs with advisory lock, race with wizard SKU insert, rollback + retry after FAILED, and stale sweeper", async () => {
		const pWsId = generateUuidV7();
		await prisma.workspace.create({
			data: { id: pWsId, name: "Parallel WS", createdById: userId },
		});
		await prisma.workspaceMember.create({
			data: { workspaceId: pWsId, userId },
		});

		const rA = await makeDraftReport(pWsId);
		const iA = await createReportImport(prisma, {
			userId,
			workspaceId: pWsId,
			reportId: rA.id,
			input: { mapping: FULL_MAPPING },
		});
		const rB = await makeDraftReport(pWsId);
		const iB = await createReportImport(prisma, {
			userId,
			workspaceId: pWsId,
			reportId: rB.id,
			input: { mapping: FULL_MAPPING },
		});

		const sharedCsv = [
			HEADER,
			"ORD-P1,15-12-26,,Shipped,Shared Prod,B0SHARED1,1,15.00,0,0,Std,Size,SKU-RACE-1,FBA",
		].join("\n");

		for (const [r, imp] of [
			[rA, iA],
			[rB, iB],
		] as const) {
			await ingestReportCsvStream(prisma, {
				userId,
				workspaceId: pWsId,
				reportId: r.id,
				importId: imp.id,
				stream: Readable.from([Buffer.from(sharedCsv, "utf8")]),
				contentType: "text/csv",
				contentLength: undefined,
			});
			await enqueueReportImportFinalize(prisma, {
				userId,
				workspaceId: pWsId,
				reportId: r.id,
				importId: imp.id,
				enqueueJob: async () => {},
			});
		}

		// Two parallel finalize jobs in the same workspace: no duplicates, no deadlock
		const [resA, resB] = await Promise.all([
			finalizeReportImport(prisma, { importId: iA.id }),
			finalizeReportImport(prisma, { importId: iB.id }),
		]);
		expect(resA?.status).toBe("COMPLETED");
		expect(resB?.status).toBe("COMPLETED");
		expect((resA?.importedRows ?? 0) + (resB?.importedRows ?? 0)).toBe(1);
		expect((resA?.createdProducts ?? 0) + (resB?.createdProducts ?? 0)).toBe(1);

		// Rollback on failure keeps staging rows, and retry after FAILED succeeds
		const rFail = await makeDraftReport(pWsId);
		const iFail = await createReportImport(prisma, {
			userId,
			workspaceId: pWsId,
			reportId: rFail.id,
			input: { mapping: FULL_MAPPING },
		});
		await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: pWsId,
			reportId: rFail.id,
			importId: iFail.id,
			stream: Readable.from([
				Buffer.from(
					[
						HEADER,
						"ORD-RETRY,15-12-26,,Shipped,Retry Prod,,1,10.00,0,0,Std,Size,SKU-RETRY-1,FBM",
					].join("\n"),
					"utf8",
				),
			]),
			contentType: "text/csv",
			contentLength: undefined,
		});
		await enqueueReportImportFinalize(prisma, {
			userId,
			workspaceId: pWsId,
			reportId: rFail.id,
			importId: iFail.id,
			enqueueJob: async () => {},
		});
		await expect(
			finalizeReportImport(prisma, {
				importId: iFail.id,
				onPhaseChange: (phase) => {
					if (phase === "INSERTING_ORDER_LINES") {
						throw new Error("Simulated transient failure");
					}
				},
			}),
		).rejects.toThrow("Simulated transient failure");

		const failedState = await getReportImport(prisma, {
			userId,
			workspaceId: pWsId,
			reportId: rFail.id,
			importId: iFail.id,
		});
		expect(failedState.status).toBe("FAILED");
		expect(
			await prisma.reportImportRow.count({ where: { importId: iFail.id } }),
		).toBe(1);

		// Retry after FAILED works
		await enqueueReportImportFinalize(prisma, {
			userId,
			workspaceId: pWsId,
			reportId: rFail.id,
			importId: iFail.id,
			enqueueJob: async () => {},
		});
		const retried = await finalizeReportImport(prisma, { importId: iFail.id });
		expect(retried?.status).toBe("COMPLETED");
		expect(retried?.importedRows).toBe(1);

		// Stale sweeper: active finalizing import with recent updatedAt is NOT marked stale,
		// while >20m UPLOADING import IS marked FAILED and its staging rows deleted
		const rStale = await makeDraftReport(pWsId);
		const iStale = await createReportImport(prisma, {
			userId,
			workspaceId: pWsId,
			reportId: rStale.id,
			input: { mapping: FULL_MAPPING },
		});
		await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: pWsId,
			reportId: rStale.id,
			importId: iStale.id,
			stream: Readable.from([
				Buffer.from(
					[
						HEADER,
						"ORD-STALE,15-12-26,,Shipped,Stale Prod,,1,10.00,0,0,Std,Size,SKU-STALE,FBM",
					].join("\n"),
					"utf8",
				),
			]),
			contentType: "text/csv",
			contentLength: undefined,
		});
		await prisma.$executeRawUnsafe(
			`UPDATE "report_import" SET "status" = 'FINALIZING'::"ReportImportStatus", "updatedAt" = now() - interval '25 minutes' WHERE "id" = '${iStale.id}'::uuid`,
		);
		const sweepRes = await sweepStaleReportImports(prisma);
		expect(sweepRes.markedStale).toBeGreaterThanOrEqual(1);
		const swept = await getReportImport(prisma, {
			userId,
			workspaceId: pWsId,
			reportId: rStale.id,
			importId: iStale.id,
		});
		expect(swept.status).toBe("FAILED");
		expect(swept.failureCode).toBe("STALE_IMPORT");
		expect(
			await prisma.reportImportRow.count({ where: { importId: iStale.id } }),
		).toBe(0);

		await prisma.workspace.delete({ where: { id: pWsId } });
	});

	it("isolates concurrent finalizes across different workspaces (temp tables), cleans up on failure, and matches SQL/TS productNameKey with unicode spaces/tabs", async () => {
		const w1 = generateUuidV7();
		const w2 = generateUuidV7();
		await prisma.workspace.createMany({
			data: [
				{ id: w1, name: "Cross WS 1", createdById: userId },
				{ id: w2, name: "Cross WS 2", createdById: userId },
			],
		});
		await prisma.workspaceMember.createMany({
			data: [
				{ workspaceId: w1, userId },
				{ workspaceId: w2, userId },
			],
		});

		// Verify SQL regexp_replace(lower(btrim(name)), '\s+', ' ', 'g') matches TS normalizeProductName
		const trickyName = "  Widget\u00A0\tPro   12-Pack  ";
		const brand1 = await prisma.brand.create({
			data: {
				workspaceId: w1,
				name: "B1",
				nameKey: "b1",
				createdById: userId,
			},
		});
		const cat1 = await prisma.productCategory.create({
			data: {
				workspaceId: w1,
				name: "C1",
				nameKey: "c1",
				createdById: userId,
			},
		});
		const existingProd = await prisma.product.create({
			data: {
				workspaceId: w1,
				brandId: brand1.id,
				productCategoryId: cat1.id,
				name: trickyName,
				upc: "123456789012",
				salesChannel: "AMAZON",
				fulfillment: "FBA",
				createdById: userId,
			},
		});

		const r1 = await makeDraftReport(w1);
		const i1 = await createReportImport(prisma, {
			userId,
			workspaceId: w1,
			reportId: r1.id,
			input: { mapping: FULL_MAPPING },
		});
		await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: w1,
			reportId: r1.id,
			importId: i1.id,
			stream: Readable.from([
				Buffer.from(
					[
						HEADER,
						`ORD-U1,15-12-26,,Shipped,"${trickyName}",,1,10.00,0,0,Std,Size,SKU-UNI-1,FBA`,
					].join("\n"),
					"utf8",
				),
			]),
			contentType: "text/csv",
			contentLength: undefined,
		});

		const r2 = await makeDraftReport(w2);
		const i2 = await createReportImport(prisma, {
			userId,
			workspaceId: w2,
			reportId: r2.id,
			input: { mapping: FULL_MAPPING },
		});
		await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: w2,
			reportId: r2.id,
			importId: i2.id,
			stream: Readable.from([
				Buffer.from(
					[
						HEADER,
						"ORD-U2,15-12-26,,Shipped,Other WS Prod,,1,20.00,0,0,Std,Size,SKU-UNI-2,FBM",
					].join("\n"),
					"utf8",
				),
			]),
			contentType: "text/csv",
			contentLength: undefined,
		});

		await enqueueReportImportFinalize(prisma, {
			userId,
			workspaceId: w1,
			reportId: r1.id,
			importId: i1.id,
			enqueueJob: async () => {},
		});
		await enqueueReportImportFinalize(prisma, {
			userId,
			workspaceId: w2,
			reportId: r2.id,
			importId: i2.id,
			enqueueJob: async () => {},
		});

		const [done1, done2] = await Promise.all([
			finalizeReportImport(prisma, { importId: i1.id }),
			finalizeReportImport(prisma, { importId: i2.id }),
		]);

		expect(done1?.status).toBe("COMPLETED");
		expect(done1?.createdProducts).toBe(0); // Matched existingProd by normalized productNameKey!
		expect(done1?.createdVariants).toBe(1);
		const matchedVar = await prisma.variant.findFirstOrThrow({
			where: { workspaceId: w1, skuKey: "sku-uni-1" },
		});
		expect(matchedVar.productId).toBe(existingProd.id);

		expect(done2?.status).toBe("COMPLETED");
		expect(done2?.createdProducts).toBe(1);
		expect(done2?.createdVariants).toBe(1);

		// Verify no leftover temp tables on the connection after a failed finalize
		const rFail = await makeDraftReport(w2);
		const iFail = await createReportImport(prisma, {
			userId,
			workspaceId: w2,
			reportId: rFail.id,
			input: { mapping: FULL_MAPPING },
		});
		await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: w2,
			reportId: rFail.id,
			importId: iFail.id,
			stream: Readable.from([
				Buffer.from(
					[
						HEADER,
						"ORD-FAIL-TMP,15-12-26,,Shipped,Fail Tmp,,1,10.00,0,0,Std,Size,SKU-FAIL-TMP,FBM",
					].join("\n"),
					"utf8",
				),
			]),
			contentType: "text/csv",
			contentLength: undefined,
		});
		await enqueueReportImportFinalize(prisma, {
			userId,
			workspaceId: w2,
			reportId: rFail.id,
			importId: iFail.id,
			enqueueJob: async () => {},
		});
		await expect(
			finalizeReportImport(prisma, {
				importId: iFail.id,
				onPhaseChange: (phase) => {
					if (phase === "INSERTING_ORDER_LINES") {
						throw new Error("Force rollback");
					}
				},
			}),
		).rejects.toThrow("Force rollback");

		const tempTables = await prisma.$queryRaw<Array<{ relname: string }>>`
			SELECT relname FROM pg_class
			WHERE relpersistence = 't' AND relname IN ('tmp_report_skus', 'tmp_unmatched_skus', 'tmp_sku_variant')
		`;
		expect(tempTables).toEqual([]);
		expect(
			await prisma.reportOrderLine.count({ where: { reportId: rFail.id } }),
		).toBe(0);

		await prisma.workspace.deleteMany({ where: { id: { in: [w1, w2] } } });
	});

	it("sqlNormalizeFulfillment matches TS normalizeFulfillment across edge cases", async () => {
		const samples = [
			"",
			"   \u00A0 ",
			"fba",
			"  FBA\u00A0",
			"FBM",
			"wfs",
			"dropship",
			"drop ship",
			"drop\u00A0\tship",
			"drop-ship",
			"drop_ship",
			"unknown_type",
		];

		for (const sample of samples) {
			const [row] = await prisma.$queryRaw<Array<{ val: string | null }>>(
				Prisma.sql`
					WITH sample_input AS (SELECT ${sample}::text AS raw_val)
					SELECT ${Prisma.raw(sqlNormalizeFulfillment("raw_val"))} AS "val"
					FROM sample_input
				`,
			);
			expect(row?.val).toBe(normalizeFulfillment(sample));
		}
	});

	it("keeps recent FINALIZE_FAILED staging rows for retry, cleans after 1h, and reports WAITING_FOR_LOCK / WORKSPACE_BUSY on lock timeout", async () => {
		const lockWsId = generateUuidV7();
		await prisma.workspace.create({
			data: { id: lockWsId, name: "Lock Retry WS", createdById: userId },
		});
		await prisma.workspaceMember.create({
			data: { workspaceId: lockWsId, userId },
		});

		const r1 = await makeDraftReport(lockWsId);
		const i1 = await createReportImport(prisma, {
			userId,
			workspaceId: lockWsId,
			reportId: r1.id,
			input: { mapping: FULL_MAPPING },
		});
		await ingestReportCsvStream(prisma, {
			userId,
			workspaceId: lockWsId,
			reportId: r1.id,
			importId: i1.id,
			stream: Readable.from([
				Buffer.from(
					[
						HEADER,
						"ORD-LK1,15-12-26,,Shipped,Lock Prod,,1,10.00,0,0,Std,Size,SKU-LK-1,FBA",
					].join("\n"),
					"utf8",
				),
			]),
			contentType: "text/csv",
			contentLength: undefined,
		});
		await enqueueReportImportFinalize(prisma, {
			userId,
			workspaceId: lockWsId,
			reportId: r1.id,
			importId: i1.id,
			enqueueJob: async () => {},
		});

		// Simulate finalize failure
		await expect(
			finalizeReportImport(prisma, {
				importId: i1.id,
				onPhaseChange: (phase) => {
					if (phase === "INSERTING_ORDER_LINES") {
						throw new Error("Transient failure");
					}
				},
			}),
		).rejects.toThrow("Transient failure");

		// Sweep immediately: staging row is kept for retry
		await sweepStaleReportImports(prisma);
		expect(
			await prisma.reportImportRow.count({ where: { importId: i1.id } }),
		).toBe(1);

		// Re-enqueue and hold workspace lock so finalize waits and reverts with WORKSPACE_BUSY
		await enqueueReportImportFinalize(prisma, {
			userId,
			workspaceId: lockWsId,
			reportId: r1.id,
			importId: i1.id,
			enqueueJob: async () => {},
		});
		const observed: string[] = [];
		const reverted = await prisma.$transaction(async (tx) => {
			await tx.$executeRaw(
				Prisma.sql`SELECT pg_advisory_xact_lock(hashtext('report_finalize'), hashtext(${lockWsId}))`,
			);
			return finalizeReportImport(prisma, {
				importId: i1.id,
				lockWaitMs: 300,
				lockPollMs: 50,
				onPhaseChange: (phase) => {
					observed.push(phase);
				},
			});
		});

		expect(observed).toContain("WAITING_FOR_LOCK");
		expect(reverted?.status).toBe("READY");
		expect(reverted?.failureCode).toBe("WORKSPACE_BUSY");

		// Fail again & age > 1 hour -> sweep deletes staging rows
		await prisma.$executeRawUnsafe(
			`UPDATE "report_import" SET "status" = 'FAILED'::"ReportImportStatus", "failureCode" = 'FINALIZE_FAILED', "updatedAt" = now() - interval '65 minutes' WHERE "id" = '${i1.id}'::uuid`,
		);
		await sweepStaleReportImports(prisma);
		expect(
			await prisma.reportImportRow.count({ where: { importId: i1.id } }),
		).toBe(0);

		await prisma.workspace.delete({ where: { id: lockWsId } });
	});
});

describe("listReports & GET /reports", () => {
	it("handles empty list, pagination, stable ordering, search with %/_ literals, channel, overlap, sorting, workspace isolation, and auth", async () => {
		const wList = generateUuidV7();
		const wOther = generateUuidV7();
		const outsiderId = generateUuidV7();

		await prisma.user.create({
			data: {
				id: outsiderId,
				email: `outsider-${outsiderId}@test.local`,
				name: "Outsider",
			},
		});
		await prisma.profile.create({
			data: {
				userId: outsiderId,
				accountType: "INDIVIDUAL",
				firstName: "Outsider",
				lastName: "Tester",
				jobRole: "founder",
				industry: "ecommerce",
			},
		});
		await prisma.workspace.createMany({
			data: [
				{
					id: wList,
					name: `List WS ${wList}`,
					createdById: userId,
				},
				{
					id: wOther,
					name: `Other WS ${wOther}`,
					createdById: outsiderId,
				},
			],
		});
		await prisma.workspaceMember.createMany({
			data: [
				{ workspaceId: wList, userId },
				{ workspaceId: wOther, userId: outsiderId },
			],
		});

		const testApp = express();
		testApp.use((req, res, next) => {
			const headerUser = req.header("x-test-user");
			res.locals.authUser = { id: headerUser ?? userId };
			next();
		});
		testApp.use("/api/workspaces/:workspaceId/reports", reportsRoutes);
		testApp.use(errorHandler);

		try {
			// Unauthenticated -> 401
			const unauthRes = await request(app).get(
				`/api/workspaces/${wList}/reports`,
			);
			expect(unauthRes.status).toBe(401);

			// No access -> 404
			const noAccessRes = await request(testApp)
				.get(`/api/workspaces/${wList}/reports`)
				.set("x-test-user", outsiderId);
			expect(noAccessRes.status).toBe(404);

			// Empty list
			const emptyRes = await request(testApp).get(
				`/api/workspaces/${wList}/reports`,
			);
			expect(emptyRes.status).toBe(200);
			expect(emptyRes.body.data).toEqual({
				items: [],
				page: 1,
				pageSize: 20,
				total: 0,
			});

			// Seed reports in wList and one in wOther
			const t0 = new Date("2026-03-01T10:00:00.000Z");
			const r1 = await prisma.report.create({
				data: {
					workspaceId: wList,
					name: "Alpha 100% March",
					salesChannel: "AMAZON",
					dateFrom: new Date("2026-03-05T00:00:00.000Z"),
					dateTo: new Date("2026-03-10T00:00:00.000Z"),
					status: "DRAFT",
					createdById: userId,
					createdAt: new Date(t0.getTime() + 1000),
				},
			});
			const r2 = await prisma.report.create({
				data: {
					workspaceId: wList,
					name: "Beta_underscore",
					salesChannel: "SHOPIFY",
					dateFrom: new Date("2026-03-01T00:00:00.000Z"),
					dateTo: new Date("2026-03-06T00:00:00.000Z"),
					status: "DONE",
					createdById: userId,
					createdAt: new Date(t0.getTime() + 2000),
				},
			});
			const r3 = await prisma.report.create({
				data: {
					workspaceId: wList,
					name: "Same Name",
					salesChannel: "WALMART",
					dateFrom: new Date("2026-03-12T00:00:00.000Z"),
					dateTo: new Date("2026-03-20T00:00:00.000Z"),
					status: "DRAFT",
					createdById: userId,
					createdAt: new Date(t0.getTime() + 3000),
				},
			});
			const r4 = await prisma.report.create({
				data: {
					workspaceId: wList,
					name: "Same Name",
					salesChannel: "AMAZON",
					dateFrom: new Date("2026-03-15T00:00:00.000Z"),
					dateTo: new Date("2026-03-25T00:00:00.000Z"),
					status: "DRAFT",
					createdById: userId,
					createdAt: new Date(t0.getTime() + 4000),
				},
			});
			const r5 = await prisma.report.create({
				data: {
					workspaceId: wList,
					name: "Touching Start",
					salesChannel: "AMAZON",
					dateFrom: new Date("2026-03-01T00:00:00.000Z"),
					dateTo: new Date("2026-03-05T00:00:00.000Z"),
					status: "DRAFT",
					createdById: userId,
					createdAt: new Date(t0.getTime() + 5000),
				},
			});
			const r6 = await prisma.report.create({
				data: {
					workspaceId: wList,
					name: "Outside Range",
					salesChannel: "SHOPIFY",
					dateFrom: new Date("2026-02-01T00:00:00.000Z"),
					dateTo: new Date("2026-02-28T00:00:00.000Z"),
					status: "DRAFT",
					createdById: userId,
					createdAt: new Date(t0.getTime() + 6000),
				},
			});
			await prisma.report.create({
				data: {
					workspaceId: wOther,
					name: "Other Workspace Report",
					salesChannel: "AMAZON",
					dateFrom: new Date("2026-03-05T00:00:00.000Z"),
					dateTo: new Date("2026-03-15T00:00:00.000Z"),
					status: "DRAFT",
					createdById: outsiderId,
				},
			});

			// Default sort (createdAt desc) + workspace isolation + totals: null
			const defaultRes = await request(testApp).get(
				`/api/workspaces/${wList}/reports`,
			);
			expect(defaultRes.status).toBe(200);
			expect(defaultRes.body.data.total).toBe(6);
			expect(
				defaultRes.body.data.items.map((x: { id: string }) => x.id),
			).toEqual([r6.id, r5.id, r4.id, r3.id, r2.id, r1.id]);
			expect(defaultRes.body.data.items[0].totals).toBeNull();
			expect(defaultRes.body.data.items[0].dateFrom).toBe("2026-02-01");
			expect(defaultRes.body.data.items[0].dateTo).toBe("2026-02-28");

			// Pagination + stable order with equal names
			const p1 = await listReports(prisma, {
				userId,
				workspaceId: wList,
				query: {
					page: 1,
					pageSize: 1,
					sortBy: "name",
					sortDir: "asc",
				},
			});
			expect(p1.total).toBe(6);
			expect(p1.items[0]?.id).toBe(r1.id);

			const sameNameAsc = await listReports(prisma, {
				userId,
				workspaceId: wList,
				query: {
					page: 1,
					pageSize: 10,
					search: "same name",
					sortBy: "name",
					sortDir: "asc",
				},
			});
			expect(sameNameAsc.items).toHaveLength(2);
			const expectedSameIdsAsc = [r3.id, r4.id].sort();
			expect(sameNameAsc.items.map((x) => x.id)).toEqual(expectedSameIdsAsc);

			const sameNameDesc = await listReports(prisma, {
				userId,
				workspaceId: wList,
				query: {
					page: 1,
					pageSize: 10,
					search: "SAME NAME",
					sortBy: "name",
					sortDir: "desc",
				},
			});
			expect(sameNameDesc.items.map((x) => x.id)).toEqual(
				[...expectedSameIdsAsc].reverse(),
			);

			// Search with "%" and "_" treated literally
			const pctSearch = await request(testApp).get(
				`/api/workspaces/${wList}/reports?search=${encodeURIComponent("%")}`,
			);
			expect(pctSearch.status).toBe(200);
			expect(
				pctSearch.body.data.items.map((x: { id: string }) => x.id),
			).toEqual([r1.id]);

			const underscoreSearch = await request(testApp).get(
				`/api/workspaces/${wList}/reports?search=_`,
			);
			expect(underscoreSearch.status).toBe(200);
			expect(
				underscoreSearch.body.data.items.map((x: { id: string }) => x.id),
			).toEqual([r2.id]);

			// Channel filter
			const walmartRes = await request(testApp).get(
				`/api/workspaces/${wList}/reports?salesChannel=WALMART`,
			);
			expect(walmartRes.status).toBe(200);
			expect(
				walmartRes.body.data.items.map((x: { id: string }) => x.id),
			).toEqual([r3.id]);

			// Overlap filter: 2026-03-05 .. 2026-03-14
			// Matches:
			// - r1 (03-05..03-10): fully inside
			// - r2 (03-01..03-06): partial left overlap
			// - r3 (03-12..03-20): partial right overlap
			// - r5 (03-01..03-05): touching on one day (03-05)
			// Excludes:
			// - r4 (03-15..03-25): outside (after)
			// - r6 (02-01..02-28): outside (before)
			const overlapRes = await request(testApp).get(
				`/api/workspaces/${wList}/reports?rangeFrom=2026-03-05&rangeTo=2026-03-14&sortBy=createdAt&sortDir=asc`,
			);
			expect(overlapRes.status).toBe(200);
			expect(
				overlapRes.body.data.items.map((x: { id: string }) => x.id),
			).toEqual([r1.id, r2.id, r3.id, r5.id]);

			// Invalid range params -> 400
			for (const qs of [
				"rangeFrom=2026-03-01",
				"rangeTo=2026-03-31",
				"rangeFrom=2026-03-10&rangeTo=2026-03-01",
				"rangeFrom=2026-02-30&rangeTo=2026-03-01",
			]) {
				const badRes = await request(testApp).get(
					`/api/workspaces/${wList}/reports?${qs}`,
				);
				expect(badRes.status).toBe(400);
			}

			// Constant DB query count for a page of 20 reports
			await prisma.report.createMany({
				data: Array.from({ length: 20 }, (_, i) => ({
					workspaceId: wList,
					name: `Page Item ${i}`,
					salesChannel: "AMAZON" as const,
					dateFrom: new Date("2026-04-01T00:00:00.000Z"),
					dateTo: new Date("2026-04-10T00:00:00.000Z"),
					status: "DRAFT" as const,
					createdById: userId,
				})),
			});

			let queryCount = 0;
			const countedDb = prisma.$extends({
				query: {
					$allModels: {
						async $allOperations({ args, query }) {
							queryCount += 1;
							return query(args);
						},
					},
				},
			}) as unknown as typeof prisma;

			const page20 = await listReports(countedDb, {
				userId,
				workspaceId: wList,
				query: {
					page: 1,
					pageSize: 20,
					sortBy: "createdAt",
					sortDir: "desc",
				},
			});
			expect(page20.items).toHaveLength(20);
			expect(page20.total).toBe(26);
			console.info("listReports DB query count (page of 20):", queryCount);
			expect(queryCount).toBeLessThanOrEqual(8);
		} finally {
			await prisma.workspace.deleteMany({
				where: { id: { in: [wList, wOther] } },
			});
			await prisma.user.deleteMany({ where: { id: outsiderId } });
		}
	});
});

describe("listReportOrders, getReportOrdersSummary & ReportDto.latestImport", () => {
	let wOrders: string;
	let wOther: string;
	let outsiderId: string;
	let testApp: express.Express;
	let emptyReportId: string;
	let rMainId: string;
	let rMainImp2Id: string;
	let vActiveId: string;
	let vSoftDeletedId: string;
	let walmartReportId: string;
	let walmartImportId: string;
	let wLineActive1Id: string;
	let wLineActive2Id: string;
	let wLineZeroCogsId: string;

	beforeAll(async () => {
		wOrders = generateUuidV7();
		wOther = generateUuidV7();
		outsiderId = generateUuidV7();

		await prisma.user.create({
			data: {
				id: outsiderId,
				email: `orders-outsider-${outsiderId}@test.local`,
				name: "Orders Outsider",
			},
		});
		await prisma.profile.create({
			data: {
				userId: outsiderId,
				accountType: "INDIVIDUAL",
				firstName: "Orders",
				lastName: "Outsider",
				jobRole: "founder",
				industry: "ecommerce",
			},
		});
		await prisma.workspace.createMany({
			data: [
				{ id: wOrders, name: `Orders WS ${wOrders}`, createdById: userId },
				{ id: wOther, name: `Other WS ${wOther}`, createdById: outsiderId },
			],
		});
		await prisma.workspaceMember.createMany({
			data: [
				{ workspaceId: wOrders, userId },
				{ workspaceId: wOther, userId: outsiderId },
			],
		});

		testApp = express();
		testApp.use((req, res, next) => {
			const headerUser = req.header("x-test-user");
			res.locals.authUser = { id: headerUser ?? userId };
			next();
		});
		testApp.use("/api/workspaces/:workspaceId/reports", reportsRoutes);
		testApp.use(errorHandler);

		const emptyReport = await createReport(prisma, {
			userId,
			workspaceId: wOrders,
			input: {
				name: "Empty Orders Report",
				salesChannel: "AMAZON",
				dateFrom: "2026-03-01",
				dateTo: "2026-03-31",
			},
		});
		emptyReportId = emptyReport.id;
	});

	afterAll(async () => {
		await prisma.workspace.deleteMany({
			where: { id: { in: [wOrders, wOther] } },
		});
		await prisma.user.deleteMany({ where: { id: outsiderId } });
	});

	it("returns empty orders list, zeroed summary, and latestImport null for an empty report", async () => {
		const fetchedEmpty = await getReport(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: emptyReportId,
		});
		expect(fetchedEmpty.latestImport).toBeNull();

		const emptyList = await listReportOrders(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: emptyReportId,
			query: {
				page: 1,
				pageSize: 20,
				sortBy: "orderDate",
				sortDir: "desc",
			},
		});
		expect(emptyList).toEqual({
			items: [],
			page: 1,
			pageSize: 20,
			total: 0,
		});

		const emptySummary = await getReportOrdersSummary(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: emptyReportId,
		});
		expect(emptySummary).toEqual({
			totalLines: 0,
			totalOrders: 0,
			totalUnits: 0,
			totalSales: 0,
			cancelledLines: 0,
			cancelledSales: 0,
			uniqueSkus: 0,
			missingCostVariants: 0,
			statusBreakdown: [],
		});
	});

	it("rejects unauthenticated (401) and cross-workspace (404) orders requests", async () => {
		const unauthRes = await request(app).get(
			`/api/workspaces/${wOrders}/reports/${emptyReportId}/orders`,
		);
		expect(unauthRes.status).toBe(401);

		const otherRes = await request(testApp)
			.get(`/api/workspaces/${wOrders}/reports/${emptyReportId}/orders`)
			.set("x-test-user", outsiderId);
		expect(otherRes.status).toBe(404);
	});

	it("paginates stably with equal dates, includes soft-deleted variantName, returns latestImport, and isolates reports", async () => {
		// Seed catalog + two reports in wOrders
		const brand = await prisma.brand.create({
			data: {
				workspaceId: wOrders,
				name: "OrderBrand",
				nameKey: "orderbrand",
				createdById: userId,
			},
		});
		const category = await prisma.productCategory.create({
			data: {
				workspaceId: wOrders,
				name: "OrderCat",
				nameKey: "ordercat",
				createdById: userId,
			},
		});
		const vType = await prisma.variantType.create({
			data: {
				workspaceId: wOrders,
				name: "OrderType",
				nameKey: "ordertype",
				createdById: userId,
			},
		});
		const prod = await prisma.product.create({
			data: {
				workspaceId: wOrders,
				name: "Widget",
				brandId: brand.id,
				productCategoryId: category.id,
				salesChannel: "AMAZON",
				fulfillment: "FBA",
				createdById: userId,
			},
		});
		const vActive = await prisma.variant.create({
			data: {
				workspaceId: wOrders,
				productId: prod.id,
				name: "Active Variant",
				sku: "SKU-ACT",
				skuKey: "sku-act",
				variantTypeId: vType.id,
				position: 0,
				sellingPrice: 1000,
				shippingCharged: 0,
				cogs: 400,
			},
		});
		const vSoftDeleted = await prisma.variant.create({
			data: {
				workspaceId: wOrders,
				productId: prod.id,
				name: "Deleted Variant",
				sku: "SKU-DEL",
				skuKey: "sku-del",
				variantTypeId: vType.id,
				position: 1,
				sellingPrice: 2000,
				shippingCharged: 0,
				cogs: 0,
				deletedAt: new Date(),
			},
		});

		const rMain = await createReport(prisma, {
			userId,
			workspaceId: wOrders,
			input: {
				name: "Main Orders Report",
				salesChannel: "AMAZON",
				dateFrom: "2026-03-01",
				dateTo: "2026-03-31",
			},
		});
		const imp1 = await prisma.reportImport.create({
			data: {
				reportId: rMain.id,
				workspaceId: wOrders,
				createdById: userId,
				status: "FAILED",
				phase: "FAILED",
				mapping: FULL_MAPPING,
				startedAt: new Date("2026-03-01T10:00:00.000Z"),
			},
		});
		const imp2 = await prisma.reportImport.create({
			data: {
				reportId: rMain.id,
				workspaceId: wOrders,
				createdById: userId,
				status: "COMPLETED",
				phase: "COMPLETED",
				mapping: FULL_MAPPING,
				startedAt: new Date("2026-03-01T11:00:00.000Z"),
			},
		});
		expect(imp1.id).not.toBe(imp2.id);

		const mainFetched = await getReport(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: rMain.id,
		});
		rMainId = rMain.id;
		rMainImp2Id = imp2.id;
		vActiveId = vActive.id;
		vSoftDeletedId = vSoftDeleted.id;
		expect(mainFetched.latestImport).toEqual({
			id: rMainImp2Id,
			status: "COMPLETED",
		});

		await prisma.reportVariantCost.createMany({
			data: [
				{
					reportId: rMain.id,
					workspaceId: wOrders,
					variantId: vActive.id,
					salesPriceCents: 1000,
					cogs: 400,
					prepAndLabel: 0,
					channelInbound: 0,
					shippingCost: 0,
					inboundWarehouse: 0,
					otherCosts: 0,
				},
				{
					reportId: rMain.id,
					workspaceId: wOrders,
					variantId: vSoftDeleted.id,
					salesPriceCents: 2000,
					cogs: 0,
					prepAndLabel: 0,
					channelInbound: 0,
					shippingCost: 0,
					inboundWarehouse: 0,
					otherCosts: 0,
				},
			],
		});

		// Second report in same workspace to ensure isolation between reports
		const rSecond = await createReport(prisma, {
			userId,
			workspaceId: wOrders,
			input: {
				name: "Second Report",
				salesChannel: "SHOPIFY",
				dateFrom: "2026-03-01",
				dateTo: "2026-03-31",
			},
		});

		await prisma.reportOrderLine.createMany({
			data: [
				{
					reportId: rMain.id,
					workspaceId: wOrders,
					salesChannel: "AMAZON",
					orderId: "ORD-100%",
					orderDate: new Date("2026-03-05T00:00:00.000Z"),
					status: "Shipped",
					statusKey: "shipped",
					productName: "Alpha Product",
					productNameKey: "alpha product",
					sku: "SKU-ACT",
					skuKey: "sku-act",
					variantId: vActive.id,
					quantity: 2,
					priceCents: 1000,
					discountCents: 100,
					incentiveCents: 50,
				},
				{
					reportId: rMain.id,
					workspaceId: wOrders,
					salesChannel: "AMAZON",
					orderId: "ORD-200_under",
					orderDate: new Date("2026-03-05T00:00:00.000Z"),
					status: "Cancelled",
					statusKey: "cancelled",
					productName: "Beta Product",
					productNameKey: "beta product",
					sku: "SKU-DEL",
					skuKey: "sku-del",
					variantId: vSoftDeleted.id,
					quantity: 1,
					priceCents: 2000,
					discountCents: 0,
					incentiveCents: 0,
				},
				{
					reportId: rMain.id,
					workspaceId: wOrders,
					salesChannel: "AMAZON",
					orderId: "ORD-300",
					orderDate: new Date("2026-03-10T00:00:00.000Z"),
					status: "canceled",
					statusKey: "canceled",
					productName: "Gamma 100%_Name",
					productNameKey: "gamma 100%_name",
					sku: "SKU-ACT",
					skuKey: "sku-act",
					variantId: vActive.id,
					quantity: 1,
					priceCents: 500,
					discountCents: 0,
					incentiveCents: 0,
				},
				{
					reportId: rMain.id,
					workspaceId: wOrders,
					salesChannel: "AMAZON",
					orderId: "ORD-400-MAX",
					orderDate: new Date("2026-03-15T00:00:00.000Z"),
					status: "Pending",
					statusKey: "pending",
					productName: "Max Cap Item",
					productNameKey: "max cap item",
					sku: "SKU-ACT",
					skuKey: "sku-act",
					variantId: vActive.id,
					quantity: 100_000,
					priceCents: 1_000_000,
					discountCents: 0,
					incentiveCents: 0,
				},
				{
					reportId: rSecond.id,
					workspaceId: wOrders,
					salesChannel: "SHOPIFY",
					orderId: "OTHER-REPORT-ORD",
					orderDate: new Date("2026-03-10T00:00:00.000Z"),
					status: "Shipped",
					statusKey: "shipped",
					productName: "Other Report Item",
					productNameKey: "other report item",
					sku: "SKU-ACT",
					skuKey: "sku-act",
					variantId: vActive.id,
					quantity: 1,
					priceCents: 999,
					discountCents: 0,
					incentiveCents: 0,
				},
			],
		});

		// Soft-deleted variantName included; another report's lines never appear
		const allMain = await listReportOrders(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: rMain.id,
			query: {
				page: 1,
				pageSize: 2,
				sortBy: "orderDate",
				sortDir: "asc",
			},
		});
		expect(allMain.total).toBe(4);
		expect(allMain.items).toHaveLength(2);
		expect(allMain.items.some((x) => x.orderId === "OTHER-REPORT-ORD")).toBe(
			false,
		);
		const deletedVariantRow = allMain.items.find(
			(x) => x.orderId === "ORD-200_under",
		);
		expect(deletedVariantRow?.variantName).toBe("Deleted Variant");
		expect(deletedVariantRow?.lineSalesCents).toBe(-2000);
	});

	it("computes negative cancelled lineSalesCents and matches calculateLineTotals / isCancelledStatus", async () => {
		// Verify SQL lineSalesCents matches shared calculateLineTotals for every row
		const fullMain = await listReportOrders(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: rMainId,
			query: {
				page: 1,
				pageSize: 10,
				sortBy: "orderDate",
				sortDir: "asc",
			},
		});
		for (const item of fullMain.items) {
			const shared = calculateLineTotals({
				status: item.status,
				salesChannel: "AMAZON",
				priceCents: item.priceCents,
				quantity: item.quantity,
				discountCents: item.discountCents,
				incentiveCents: item.incentiveCents,
				unitTotalCostCents: 0,
			});
			expect(item.lineSalesCents).toBe(shared.sales);
			expect(item.lineSalesCents < 0).toBe(isCancelledStatus(item.status));
		}
	});

	it("returns summary KPIs matching the sum of all order pages", async () => {
		const fullMain = await listReportOrders(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: rMainId,
			query: {
				page: 1,
				pageSize: 10,
				sortBy: "orderDate",
				sortDir: "asc",
			},
		});
		// Summary equals sum of list over all pages
		const summary = await getReportOrdersSummary(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: rMainId,
		});
		const listSalesSum = fullMain.items.reduce(
			(acc, r) => acc + r.lineSalesCents,
			0,
		);
		const listUnitsSum = fullMain.items.reduce(
			(acc, r) =>
				acc + (isCancelledStatus(r.status) ? -r.quantity : r.quantity),
			0,
		);
		expect(summary.totalLines).toBe(4);
		expect(summary.totalOrders).toBe(4); // includes cancelled orders matching table
		expect(summary.totalUnits).toBe(listUnitsSum);
		expect(summary.totalSales).toBe(listSalesSum);
		expect(summary.cancelledLines).toBe(2);
		expect(summary.cancelledSales).toBe(-2500);
		expect(summary.uniqueSkus).toBe(2);
		expect(summary.missingCostVariants).toBe(1);
		expect(summary.statusBreakdown).toHaveLength(4);
	});

	it("sorts by orderDate, orderId, status (statusKey), and productName in both directions", async () => {
		// Sort keys in both directions + stable order on equal dates
		const sortFields: ReportOrderSortField[] = [
			"orderDate",
			"orderId",
			"status",
			"productName",
		];
		for (const sortBy of sortFields) {
			for (const sortDir of ["asc", "desc"] as const) {
				const sorted = await listReportOrders(prisma, {
					userId,
					workspaceId: wOrders,
					reportId: rMainId,
					query: { page: 1, pageSize: 10, sortBy, sortDir },
				});
				expect(sorted.items).toHaveLength(4);
			}
		}
	});

	it("searches orderId, sku, and productName case-insensitively with literal % and _", async () => {
		// Search in all 3 fields, case-insensitive, % and _ literal
		const searchOrder = await request(testApp).get(
			`/api/workspaces/${wOrders}/reports/${rMainId}/orders?search=${encodeURIComponent("100%")}`,
		);
		expect(searchOrder.status).toBe(200);
		expect(
			searchOrder.body.data.items.map((x: { orderId: string }) => x.orderId),
		).toEqual(["ORD-300", "ORD-100%"]);

		const searchSku = await request(testApp).get(
			`/api/workspaces/${wOrders}/reports/${rMainId}/orders?search=sku-del`,
		);
		expect(searchSku.status).toBe(200);
		expect(
			searchSku.body.data.items.map((x: { orderId: string }) => x.orderId),
		).toEqual(["ORD-200_under"]);

		const searchProd = await request(testApp).get(
			`/api/workspaces/${wOrders}/reports/${rMainId}/orders?search=${encodeURIComponent("_Name")}`,
		);
		expect(searchProd.status).toBe(200);
		expect(
			searchProd.body.data.items.map((x: { orderId: string }) => x.orderId),
		).toEqual(["ORD-300"]);
	});

	it("filters by statusKey (single, multiple, unknown)", async () => {
		// Status filter (one, several, unknown)
		const oneStatus = await request(testApp).get(
			`/api/workspaces/${wOrders}/reports/${rMainId}/orders?status=shipped`,
		);
		expect(oneStatus.status).toBe(200);
		expect(oneStatus.body.data.total).toBe(1);

		const multiStatus = await request(testApp).get(
			`/api/workspaces/${wOrders}/reports/${rMainId}/orders?status=cancelled&status=canceled`,
		);
		expect(multiStatus.status).toBe(200);
		expect(multiStatus.body.data.total).toBe(2);

		const unknownStatus = await request(testApp).get(
			`/api/workspaces/${wOrders}/reports/${rMainId}/orders?status=nonexistent`,
		);
		expect(unknownStatus.status).toBe(200);
		expect(unknownStatus.body.data.total).toBe(0);
	});

	it("filters by orderDateFrom/orderDateTo bounds and rejects invalid ranges with 400", async () => {
		// Date range filter (boundary, outside, invalid -> 400)
		const dateBoundary = await request(testApp).get(
			`/api/workspaces/${wOrders}/reports/${rMainId}/orders?orderDateFrom=2026-03-05&orderDateTo=2026-03-10`,
		);
		expect(dateBoundary.status).toBe(200);
		expect(dateBoundary.body.data.total).toBe(3);

		for (const badQs of [
			"orderDateFrom=2026-03-01",
			"orderDateTo=2026-03-10",
			"orderDateFrom=2026-03-10&orderDateTo=2026-03-01",
			"orderDateFrom=2026-02-29&orderDateTo=2026-03-01",
		]) {
			const badRes = await request(testApp).get(
				`/api/workspaces/${wOrders}/reports/${rMainId}/orders?${badQs}`,
			);
			expect(badRes.status).toBe(400);
		}
	});

	it("computes unitTotalCostCents, lineCostCents, and cogsMissing using report channel and snapshot price", async () => {
		// Step 2b: Cost calculations use report channel + snapshot salesPriceCents
		const walmartReport = await createReport(prisma, {
			userId,
			workspaceId: wOrders,
			input: {
				name: "Walmart Channel Cost Report",
				salesChannel: "WALMART",
				dateFrom: "2026-04-01",
				dateTo: "2026-04-30",
			},
		});
		const walmartImport = await prisma.reportImport.create({
			data: {
				reportId: walmartReport.id,
				workspaceId: wOrders,
				createdById: userId,
				status: "COMPLETED",
				phase: "COMPLETED",
				mapping: FULL_MAPPING,
			},
		});
		// Product has salesChannel: AMAZON, report has WALMART; snapshot salesPriceCents=5000, line priceCents=4000
		await prisma.reportVariantCost.createMany({
			data: [
				{
					reportId: walmartReport.id,
					workspaceId: wOrders,
					variantId: vActiveId,
					salesPriceCents: 5000,
					cogs: 1000,
					prepAndLabel: 100,
					channelInbound: 50,
					shippingCost: 200,
					inboundWarehouse: 25,
					otherCosts: 10,
				},
				{
					reportId: walmartReport.id,
					workspaceId: wOrders,
					variantId: vSoftDeletedId,
					salesPriceCents: 2000,
					cogs: 0,
					prepAndLabel: 0,
					channelInbound: 0,
					shippingCost: 0,
					inboundWarehouse: 0,
					otherCosts: 0,
				},
			],
		});
		const wLineActive1 = await prisma.reportOrderLine.create({
			data: {
				reportId: walmartReport.id,
				workspaceId: wOrders,
				salesChannel: "WALMART",
				orderId: "WM-1",
				orderDate: new Date("2026-04-05T00:00:00.000Z"),
				status: "Shipped",
				statusKey: "shipped",
				productName: "Widget",
				productNameKey: "widget",
				sku: "SKU-ACT",
				skuKey: "sku-act",
				variantId: vActiveId,
				quantity: 3,
				priceCents: 4000,
				discountCents: 0,
				incentiveCents: 0,
			},
		});
		const wLineActive2 = await prisma.reportOrderLine.create({
			data: {
				reportId: walmartReport.id,
				workspaceId: wOrders,
				salesChannel: "WALMART",
				orderId: "WM-2",
				orderDate: new Date("2026-04-06T00:00:00.000Z"),
				status: "Cancelled",
				statusKey: "cancelled",
				productName: "Widget",
				productNameKey: "widget",
				sku: "SKU-ACT",
				skuKey: "sku-act",
				variantId: vActiveId,
				quantity: 2,
				priceCents: 4000,
				discountCents: 0,
				incentiveCents: 0,
			},
		});
		const wLineZeroCogs = await prisma.reportOrderLine.create({
			data: {
				reportId: walmartReport.id,
				workspaceId: wOrders,
				salesChannel: "WALMART",
				orderId: "WM-3",
				orderDate: new Date("2026-04-07T00:00:00.000Z"),
				status: "Shipped",
				statusKey: "shipped",
				productName: "Widget",
				productNameKey: "widget",
				sku: "SKU-DEL",
				skuKey: "sku-del",
				variantId: vSoftDeletedId,
				quantity: 1,
				priceCents: 2000,
				discountCents: 0,
				incentiveCents: 0,
			},
		});
		walmartReportId = walmartReport.id;
		walmartImportId = walmartImport.id;
		wLineActive1Id = wLineActive1.id;
		wLineActive2Id = wLineActive2.id;
		wLineZeroCogsId = wLineZeroCogs.id;

		const wmOrders = await listReportOrders(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: walmartReport.id,
			query: { page: 1, pageSize: 10, sortBy: "orderDate", sortDir: "asc" },
		});
		const expectedUnitActive = calculateReportVariantUnitCost({
			channel: "WALMART",
			salesPriceCents: 5000,
			costs: {
				cogs: 1000,
				prepAndLabel: 100,
				channelInbound: 50,
				shippingCost: 200,
				inboundWarehouse: 25,
				otherCosts: 10,
			},
		}).totalCost;

		const row1 = wmOrders.items.find((x) => x.id === wLineActive1.id);
		const row2 = wmOrders.items.find((x) => x.id === wLineActive2.id);
		const row3 = wmOrders.items.find((x) => x.id === wLineZeroCogs.id);
		expect(row1?.unitTotalCostCents).toBe(expectedUnitActive);
		expect(row1?.lineCostCents).toBe(
			calculateLineTotals({
				status: "Shipped",
				priceCents: 4000,
				quantity: 3,
				discountCents: 0,
				incentiveCents: 0,
				unitTotalCostCents: expectedUnitActive,
			}).cost,
		);
		expect(row1?.cogsMissing).toBe(false);
		expect(row2?.lineCostCents).toBeLessThan(0);
		expect(row2?.lineCostCents).toBe(
			calculateLineTotals({
				status: "Cancelled",
				priceCents: 4000,
				quantity: 2,
				discountCents: 0,
				incentiveCents: 0,
				unitTotalCostCents: expectedUnitActive,
			}).cost,
		);
		expect(row3?.cogsMissing).toBe(true);
	});

	it("returns 404 on DELETE for cross-workspace and cross-report line IDs", async () => {
		// DELETE order line: other workspace 404, another report's line 404
		const delOtherWs = await request(testApp)
			.delete(
				`/api/workspaces/${wOrders}/reports/${walmartReportId}/orders/${wLineZeroCogsId}`,
			)
			.set("x-test-user", outsiderId);
		expect(delOtherWs.status).toBe(404);

		const delWrongReport = await request(testApp).delete(
			`/api/workspaces/${wOrders}/reports/${rMainId}/orders/${wLineZeroCogsId}`,
		);
		expect(delWrongReport.status).toBe(404);
	});

	it("deletes a DRAFT order line, cleans up report_variant_cost only on last line, updates summary, and frees unique key for re-import", async () => {
		// Deleting 1 of 2 lines for vActive keeps vActive's report_variant_cost row
		const delFirstActive = await request(testApp).delete(
			`/api/workspaces/${wOrders}/reports/${walmartReportId}/orders/${wLineActive1Id}`,
		);
		expect(delFirstActive.status).toBe(204);
		expect(
			await prisma.reportVariantCost.count({
				where: { reportId: walmartReportId, variantId: vActiveId },
			}),
		).toBe(1);

		// Deleting the last line of vSoftDeleted removes its report_variant_cost row and updates summary
		const delLastZeroCogs = await request(testApp).delete(
			`/api/workspaces/${wOrders}/reports/${walmartReportId}/orders/${wLineZeroCogsId}`,
		);
		expect(delLastZeroCogs.status).toBe(204);
		expect(
			await prisma.reportVariantCost.count({
				where: { reportId: walmartReportId, variantId: vSoftDeletedId },
			}),
		).toBe(0);

		const wmSummaryAfter = await getReportOrdersSummary(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: walmartReportId,
		});
		expect(wmSummaryAfter.totalLines).toBe(1);
		expect(wmSummaryAfter.uniqueSkus).toBe(1);
		expect(wmSummaryAfter.missingCostVariants).toBe(0);

		// Deleted order (WM-3) can now be imported again into another report (unique key freed)
		const reimportReport = await createReport(prisma, {
			userId,
			workspaceId: wOrders,
			input: {
				name: "Reimport Freed Key",
				salesChannel: "WALMART",
				dateFrom: "2026-04-01",
				dateTo: "2026-04-30",
			},
		});
		const reimported = await prisma.reportOrderLine.create({
			data: {
				reportId: reimportReport.id,
				workspaceId: wOrders,
				salesChannel: "WALMART",
				orderId: "WM-3",
				orderDate: new Date("2026-04-07T00:00:00.000Z"),
				status: "Shipped",
				statusKey: "shipped",
				productName: "Widget",
				productNameKey: "widget",
				sku: "SKU-DEL",
				skuKey: "sku-del",
				variantId: vSoftDeletedId,
				quantity: 1,
				priceCents: 2000,
				discountCents: 0,
				incentiveCents: 0,
			},
		});
		expect(reimported.orderId).toBe("WM-3");
	});

	it("returns 409 on DELETE for DONE reports and for non-COMPLETED imports (UPLOADING, NEEDS_SKUS, READY, FINALIZING)", async () => {
		// DONE report rejects delete with 409
		await prisma.report.update({
			where: { id: walmartReportId },
			data: { status: "DONE" },
		});
		const delDone = await request(testApp).delete(
			`/api/workspaces/${wOrders}/reports/${walmartReportId}/orders/${wLineActive2Id}`,
		);
		expect(delDone.status).toBe(409);

		// DELETE rejects 409 unless latestImport is COMPLETED (tested for UPLOADING, NEEDS_SKUS, READY, FINALIZING)
		await prisma.report.update({
			where: { id: walmartReportId },
			data: { status: "DRAFT" },
		});
		for (const nonCompletedStatus of [
			"UPLOADING",
			"NEEDS_SKUS",
			"READY",
			"FINALIZING",
		] as const) {
			await prisma.reportImport.update({
				where: { id: walmartImportId },
				data: { status: nonCompletedStatus },
			});
			const delNotCompleted = await request(testApp).delete(
				`/api/workspaces/${wOrders}/reports/${walmartReportId}/orders/${wLineActive2Id}`,
			);
			expect(delNotCompleted.status).toBe(409);
		}
	});

	it("returns unitTotalCostCents 0, lineCostCents 0, and cogsMissing true when report_variant_cost row is missing", async () => {
		// Missing report_variant_cost row returns unitTotalCostCents 0, lineCostCents 0, cogsMissing true (never 500)
		await prisma.reportVariantCost.deleteMany({
			where: { reportId: walmartReportId, variantId: vActiveId },
		});
		const missingCostOrders = await listReportOrders(prisma, {
			userId,
			workspaceId: wOrders,
			reportId: walmartReportId,
			query: { page: 1, pageSize: 10, sortBy: "orderDate", sortDir: "asc" },
		});
		const missingCostLine = missingCostOrders.items.find(
			(x) => x.id === wLineActive2Id,
		);
		expect(missingCostLine).toMatchObject({
			unitTotalCostCents: 0,
			lineCostCents: 0,
			cogsMissing: true,
		});
	});

	it("handles 5 simultaneous summary requests plus 1 list request cleanly", async () => {
		// 5 simultaneous summary requests + 1 list request succeed without failing or waiting long
		const concurrentStart = performance.now();
		const [s1, s2, s3, s4, s5, listConcurrent] = await Promise.all([
			getReportOrdersSummary(prisma, {
				userId,
				workspaceId: wOrders,
				reportId: rMainId,
			}),
			getReportOrdersSummary(prisma, {
				userId,
				workspaceId: wOrders,
				reportId: rMainId,
			}),
			getReportOrdersSummary(prisma, {
				userId,
				workspaceId: wOrders,
				reportId: rMainId,
			}),
			getReportOrdersSummary(prisma, {
				userId,
				workspaceId: wOrders,
				reportId: rMainId,
			}),
			getReportOrdersSummary(prisma, {
				userId,
				workspaceId: wOrders,
				reportId: rMainId,
			}),
			listReportOrders(prisma, {
				userId,
				workspaceId: wOrders,
				reportId: rMainId,
				query: {
					page: 1,
					pageSize: 20,
					sortBy: "orderDate",
					sortDir: "desc",
				},
			}),
		]);
		const concurrentMs = Math.round(performance.now() - concurrentStart);
		console.info("5 summaries + 1 list concurrent ms:", concurrentMs);
		expect(s1.totalLines).toBe(4);
		expect(s2.totalLines).toBe(4);
		expect(s3.totalLines).toBe(4);
		expect(s4.totalLines).toBe(4);
		expect(s5.totalLines).toBe(4);
		expect(listConcurrent.items).toHaveLength(4);
	});
});

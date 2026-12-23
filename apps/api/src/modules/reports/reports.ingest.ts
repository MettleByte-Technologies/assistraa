import { type Readable, Transform, type TransformCallback } from "node:stream";
import {
	REPORT_IMPORT_LIMITS,
	type ReportImportDto,
	type ReportImportErrorSample,
	type ReportImportMapping,
	reportImportMappingSchema,
	type ValidatedImportRow,
	validateImportRow,
} from "@workspace/shared";
import { CsvError, parse } from "csv-parse";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import { logger } from "../../lib/logger";
import { resolveWorkspaceCatalogAccess } from "../catalog/catalog-lookup";
import {
	type ReportImportRowRecord,
	toReportImportDto,
} from "./reports.service";

export const REPORT_INGEST_BATCH_SIZE = 5_000;
export const REPORT_MAX_ERROR_SAMPLES = 200;
export const REPORT_MAX_STATUS_COUNTS = 50;
export const REPORT_CSV_MAX_RECORD_SIZE = 65_536;
export const REPORT_UPLOAD_REQUEST_TIMEOUT_MS = 10 * 60 * 1000;

interface StagingRowItem {
	rowNumber: number;
	row: ValidatedImportRow;
}

interface ActiveIngest {
	controller: AbortController;
	done: Promise<void>;
}

export interface LiveIngestProgress {
	processedRows: number;
	processedBytes: number;
	totalBytes?: number;
}

const activeIngests = new Map<string, ActiveIngest>();
const activeIngestProgress = new Map<string, LiveIngestProgress>();

export function getLiveIngestProgress(
	importId: string,
): LiveIngestProgress | undefined {
	return activeIngestProgress.get(importId);
}

/** Aborts an in-flight CSV ingest for the given importId and waits for the stream to stop. */
export async function abortActiveIngest(importId: string): Promise<void> {
	const active = activeIngests.get(importId);
	if (!active) return;
	active.controller.abort();
	await active.done.catch(() => {});
}

class CsvByteAndEncodingGuard extends Transform {
	private totalBytes = 0;
	private headBytes = Buffer.alloc(0);
	private checkedBom = false;

	constructor(private readonly maxFileBytes: number) {
		super();
	}

	getTotalBytesRead(): number {
		return this.totalBytes;
	}

	override _transform(
		chunk: Buffer | string,
		encoding: BufferEncoding,
		callback: TransformCallback,
	): void {
		const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding);
		this.totalBytes += buf.length;
		if (this.totalBytes > this.maxFileBytes) {
			callback(
				new AppError(
					413,
					"CSV file exceeds the maximum allowed size",
					"PAYLOAD_TOO_LARGE",
				),
			);
			return;
		}

		if (!this.checkedBom) {
			this.headBytes = Buffer.concat([this.headBytes, buf]).subarray(0, 4);
			if (this.headBytes.length >= 2) {
				this.checkedBom = true;
				const b0 = this.headBytes[0];
				const b1 = this.headBytes[1];
				if ((b0 === 0xff && b1 === 0xfe) || (b0 === 0xfe && b1 === 0xff)) {
					callback(
						new AppError(
							400,
							"UTF-16 encoding is not supported; please upload a UTF-8 CSV file",
							"UNSUPPORTED_ENCODING",
						),
					);
					return;
				}
			}
		}

		if (buf.includes(0x00)) {
			callback(
				new AppError(
					400,
					"Binary or UTF-16 content (NUL bytes) is not supported",
					"UNSUPPORTED_ENCODING",
				),
			);
			return;
		}

		callback(null, buf);
	}
}

function isAllowedCsvContentType(contentType: string | undefined): boolean {
	if (!contentType) return false;
	const mime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
	return mime === "text/csv" || mime === "application/octet-stream";
}

function formatSqlDate(row: ValidatedImportRow): string {
	const yyyy = String(row.orderDate.year).padStart(4, "0");
	const mm = String(row.orderDate.month).padStart(2, "0");
	const dd = String(row.orderDate.day).padStart(2, "0");
	return `${yyyy}-${mm}-${dd}`;
}

async function insertStagingBatch(
	db: PrismaClient,
	importId: string,
	batch: readonly StagingRowItem[],
	processedRowsSoFar?: number,
): Promise<void> {
	if (batch.length === 0) return;

	const importIds: string[] = [];
	const rowNumbers: number[] = [];
	const orderIds: string[] = [];
	const orderDates: string[] = [];
	const statuses: string[] = [];
	const statusKeys: string[] = [];
	const productNames: string[] = [];
	const productNameKeys: string[] = [];
	const asins: Array<string | null> = [];
	const skus: Array<string | null> = [];
	const skuKeys: Array<string | null> = [];
	const variantNames: Array<string | null> = [];
	const variantTypes: Array<string | null> = [];
	const fulfillmentRaws: Array<string | null> = [];
	const quantities: number[] = [];
	const priceCents: number[] = [];
	const discountCents: number[] = [];
	const incentiveCents: number[] = [];

	for (const item of batch) {
		const { row } = item;
		importIds.push(importId);
		rowNumbers.push(item.rowNumber);
		orderIds.push(row.orderId);
		orderDates.push(formatSqlDate(row));
		statuses.push(row.status);
		statusKeys.push(row.statusKey);
		productNames.push(row.productName);
		productNameKeys.push(row.productNameKey);
		asins.push(row.asin);
		skus.push(row.sku);
		skuKeys.push(row.skuKey);
		variantNames.push(row.variantName);
		variantTypes.push(row.variantType);
		fulfillmentRaws.push(row.fulfillmentRaw);
		quantities.push(row.quantity);
		priceCents.push(row.priceCents);
		discountCents.push(row.discountCents);
		incentiveCents.push(row.incentiveCents);
	}

	const insertCte = Prisma.sql`
		INSERT INTO "report_import_row" (
			"importId", "rowNumber", "orderId", "orderDate", "status", "statusKey",
			"productName", "productNameKey", "asin", "sku", "skuKey",
			"variantName", "variantType", "fulfillmentRaw",
			"quantity", "priceCents", "discountCents", "incentiveCents", "rowState"
		)
		SELECT
			t."importId", t."rowNumber", t."orderId", t."orderDate", t."status", t."statusKey",
			t."productName", t."productNameKey", t."asin", t."sku", t."skuKey",
			t."variantName", t."variantType", t."fulfillmentRaw",
			t."quantity", t."priceCents", t."discountCents", t."incentiveCents",
			'OK'::"ReportImportRowState"
		FROM UNNEST(
			${importIds}::uuid[],
			${rowNumbers}::int4[],
			${orderIds}::text[],
			${orderDates}::date[],
			${statuses}::text[],
			${statusKeys}::text[],
			${productNames}::text[],
			${productNameKeys}::text[],
			${asins}::text[],
			${skus}::text[],
			${skuKeys}::text[],
			${variantNames}::text[],
			${variantTypes}::text[],
			${fulfillmentRaws}::text[],
			${quantities}::int4[],
			${priceCents}::int4[],
			${discountCents}::int4[],
			${incentiveCents}::int4[]
		) AS t(
			"importId", "rowNumber", "orderId", "orderDate", "status", "statusKey",
			"productName", "productNameKey", "asin", "sku", "skuKey",
			"variantName", "variantType", "fulfillmentRaw",
			"quantity", "priceCents", "discountCents", "incentiveCents"
		)
	`;

	if (processedRowsSoFar !== undefined) {
		await db.$executeRaw(
			Prisma.sql`
				WITH ins AS (
					${insertCte}
					RETURNING 1
				)
				UPDATE "report_import"
				SET "processedRows" = ${processedRowsSoFar}, "updatedAt" = now()
				WHERE "id" = ${importId}::uuid
					AND EXISTS (SELECT 1 FROM ins)
			`,
		);
		return;
	}

	await db.$executeRaw(insertCte);
}

function toSafeIngestError(err: unknown, currentRowNumber: number): AppError {
	if (err instanceof AppError) {
		return err;
	}
	if (err instanceof CsvError) {
		const rowHint =
			typeof err.lines === "number" && err.lines > 0
				? err.lines
				: Math.max(1, currentRowNumber);
		if (err.code === "CSV_MAX_RECORD_SIZE") {
			return new AppError(
				400,
				`CSV record exceeds 64 KB limit near row ${rowHint}`,
				"CSV_RECORD_TOO_LARGE",
			);
		}
		return new AppError(
			400,
			`Malformed CSV near row ${rowHint}: unbalanced or invalid quote`,
			"MALFORMED_CSV",
		);
	}
	return new AppError(500, "Failed to ingest CSV file", "INGEST_FAILED");
}

export async function ingestReportCsvStream(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		importId: string;
		stream: Readable;
		contentType: string | undefined;
		contentLength: string | undefined;
		maxFileBytes?: number;
		maxRows?: number;
		batchSize?: number;
	},
): Promise<ReportImportDto> {
	const maxFileBytes = params.maxFileBytes ?? REPORT_IMPORT_LIMITS.maxFileBytes;
	const maxRows = params.maxRows ?? REPORT_IMPORT_LIMITS.maxRows;
	const batchSize = params.batchSize ?? REPORT_INGEST_BATCH_SIZE;

	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	if (!isAllowedCsvContentType(params.contentType)) {
		throw new AppError(
			400,
			"Content-Type must be text/csv or application/octet-stream",
			"INVALID_CONTENT_TYPE",
		);
	}

	const parsedContentLength =
		params.contentLength !== undefined ? Number(params.contentLength) : NaN;
	const declaredTotalBytes =
		Number.isFinite(parsedContentLength) && parsedContentLength > 0
			? parsedContentLength
			: undefined;

	if (declaredTotalBytes !== undefined && declaredTotalBytes > maxFileBytes) {
		throw new AppError(
			413,
			"CSV file exceeds the maximum allowed size",
			"PAYLOAD_TOO_LARGE",
		);
	}

	const claimed = await db.$queryRaw<Array<{ mapping: unknown }>>(
		Prisma.sql`
			UPDATE "report_import"
			SET "phase" = 'INGESTING', "updatedAt" = now()
			WHERE "id" = ${params.importId}::uuid
				AND "reportId" = ${params.reportId}::uuid
				AND "workspaceId" = ${workspace.id}::uuid
				AND "status" = 'UPLOADING'::"ReportImportStatus"
				AND "phase" = 'UPLOADING'
			RETURNING "mapping"
		`,
	);

	if (claimed.length === 0) {
		const exists = await db.reportImport.findFirst({
			where: {
				id: params.importId,
				reportId: params.reportId,
				workspaceId: workspace.id,
			},
			select: { id: true },
		});
		if (!exists) {
			throw new AppError(404, "Report import not found");
		}
		throw new AppError(
			409,
			"Import upload has already started or completed",
			"CONFLICT",
		);
	}

	const mapping: ReportImportMapping = reportImportMappingSchema.parse(
		claimed[0]?.mapping,
	);
	const maxMappedIndex = Math.max(
		...Object.values(mapping).filter((v): v is number => v !== undefined),
	);

	const controller = new AbortController();
	let resolveDone!: () => void;
	const done = new Promise<void>((resolve) => {
		resolveDone = resolve;
	});
	activeIngests.set(params.importId, { controller, done });
	activeIngestProgress.set(params.importId, {
		processedRows: 0,
		processedBytes: 0,
		...(declaredTotalBytes !== undefined
			? { totalBytes: declaredTotalBytes }
			: {}),
	});

	let header: string[] | null = null;
	let totalRows = 0;
	let invalidRows = 0;
	const statusCounts: Record<string, number> = {};
	let statusKeyCount = 0;
	const errorSamples: ReportImportErrorSample[] = [];
	const errorCounts: Record<string, number> = {};
	let batch: StagingRowItem[] = [];
	let clientDisconnected = false;
	let streamEnded = false;

	const onAborted = () => {
		clientDisconnected = true;
	};
	const onEnd = () => {
		streamEnded = true;
	};
	const onClose = () => {
		if (!streamEnded) {
			clientDisconnected = true;
		}
	};
	params.stream.on("aborted", onAborted);
	params.stream.on("end", onEnd);
	params.stream.on("close", onClose);

	const guard = new CsvByteAndEncodingGuard(maxFileBytes);
	const parser = parse({
		bom: true,
		delimiter: ",",
		skip_empty_lines: true,
		relax_column_count: true,
		max_record_size: REPORT_CSV_MAX_RECORD_SIZE,
	});

	const onCancelAbort = () => {
		const abortErr = new AppError(
			409,
			"Import was cancelled during upload",
			"CONFLICT",
		);
		guard.destroy(abortErr);
		parser.destroy(abortErr);
	};
	controller.signal.addEventListener("abort", onCancelAbort, { once: true });

	params.stream.on("error", (err) => {
		guard.destroy(err);
	});
	guard.on("error", (err) => {
		parser.destroy(err);
	});
	params.stream.pipe(guard).pipe(parser);

	try {
		for await (const rawRecord of parser as AsyncIterable<string[]>) {
			if (controller.signal.aborted) {
				throw new AppError(
					409,
					"Import was cancelled during upload",
					"CONFLICT",
				);
			}
			if (clientDisconnected) {
				throw new AppError(
					400,
					"Client disconnected during CSV upload",
					"UPLOAD_ABORTED",
				);
			}

			if (rawRecord.every((cell) => cell.trim() === "")) {
				continue;
			}

			if (header === null) {
				header = rawRecord;
				if (maxMappedIndex >= header.length) {
					throw new AppError(
						400,
						"Mapped column index exceeds CSV header column count",
						"INVALID_MAPPING",
					);
				}
				continue;
			}

			totalRows += 1;
			if (totalRows > maxRows) {
				throw new AppError(
					400,
					`CSV file exceeds the ${maxRows} row limit`,
					"TOO_MANY_ROWS",
				);
			}

			if (rawRecord.length !== header.length) {
				invalidRows += 1;
				errorCounts.column_count = (errorCounts.column_count ?? 0) + 1;
				if (errorSamples.length < REPORT_MAX_ERROR_SAMPLES) {
					errorSamples.push({
						row: totalRows,
						field: "row",
						code: "column_count",
					});
				}
				continue;
			}

			const result = validateImportRow(rawRecord, mapping);
			if (!result.ok) {
				invalidRows += 1;
				const { code, field } = result.error;
				errorCounts[code] = (errorCounts[code] ?? 0) + 1;
				if (errorSamples.length < REPORT_MAX_ERROR_SAMPLES) {
					errorSamples.push({ row: totalRows, field, code });
				}
				continue;
			}

			const statusLabel = result.row.status;
			if (statusLabel in statusCounts) {
				statusCounts[statusLabel] = (statusCounts[statusLabel] ?? 0) + 1;
			} else if (statusKeyCount < REPORT_MAX_STATUS_COUNTS) {
				statusCounts[statusLabel] = 1;
				statusKeyCount += 1;
			}

			batch.push({ rowNumber: totalRows, row: result.row });

			if (batch.length >= batchSize) {
				await insertStagingBatch(db, params.importId, batch, totalRows);
				batch = [];
				activeIngestProgress.set(params.importId, {
					processedRows: totalRows,
					processedBytes: guard.getTotalBytesRead(),
					...(declaredTotalBytes !== undefined
						? { totalBytes: declaredTotalBytes }
						: {}),
				});
			}
		}

		if (clientDisconnected) {
			throw new AppError(
				400,
				"Client disconnected during CSV upload",
				"UPLOAD_ABORTED",
			);
		}

		if (header === null) {
			throw new AppError(
				400,
				"CSV file is empty or missing a header row",
				"MISSING_HEADER",
			);
		}

		if (batch.length > 0) {
			await insertStagingBatch(db, params.importId, batch, totalRows);
			batch = [];
			activeIngestProgress.set(params.importId, {
				processedRows: totalRows,
				processedBytes: guard.getTotalBytesRead(),
				...(declaredTotalBytes !== undefined
					? { totalBytes: declaredTotalBytes }
					: {}),
			});
		}

		const [counts] = await db.$queryRaw<Array<{ blankSkuRows: number }>>(
			Prisma.sql`
				SELECT
					COALESCE(COUNT(*) FILTER (WHERE "skuKey" IS NULL), 0)::int AS "blankSkuRows"
				FROM "report_import_row"
				WHERE "importId" = ${params.importId}::uuid
			`,
		);

		const blankSkuRows = counts?.blankSkuRows ?? 0;
		const nextStatus = blankSkuRows > 0 ? "NEEDS_SKUS" : "READY";

		const [updated] = await db.$queryRaw<ReportImportRowRecord[]>(
			Prisma.sql`
				UPDATE "report_import"
				SET
					"status" = ${nextStatus}::"ReportImportStatus",
					"phase" = ${nextStatus},
					"totalRows" = ${totalRows},
					"processedRows" = ${totalRows},
					"invalidRows" = ${invalidRows},
					"blankSkuRows" = ${blankSkuRows},
					"statusCounts" = ${JSON.stringify(statusCounts)}::jsonb,
					"errorSamples" = ${JSON.stringify(errorSamples)}::jsonb,
					"errorCounts" = ${JSON.stringify(errorCounts)}::jsonb,
					"updatedAt" = now()
				WHERE "id" = ${params.importId}::uuid
					AND "status" = 'UPLOADING'::"ReportImportStatus"
				RETURNING
					"id", "reportId", "workspaceId", "status", "phase",
					"totalRows", "processedRows", "invalidRows",
					"duplicateInFileRows", "duplicateExistingRows", "skippedRows",
					"importedRows", "blankSkuRows", "createdProducts", "createdVariants",
					"fulfillmentFallbackRows", "multiPriceSkus", "statusCounts", "errorSamples", "errorCounts",
					"failureCode", "failureMessage", "startedAt", "finishedAt", "updatedAt"
			`,
		);

		if (!updated) {
			await db.$executeRaw(
				Prisma.sql`DELETE FROM "report_import_row" WHERE "importId" = ${params.importId}::uuid`,
			);
			throw new AppError(409, "Import was cancelled during upload", "CONFLICT");
		}
		return toReportImportDto(updated);
	} catch (err) {
		if (controller.signal.aborted) {
			try {
				await db.$executeRaw(
					Prisma.sql`DELETE FROM "report_import_row" WHERE "importId" = ${params.importId}::uuid`,
				);
			} catch (cleanupErr) {
				logger.error(
					{
						importId: params.importId,
						err:
							cleanupErr instanceof Error
								? cleanupErr.message
								: "Cleanup error",
					},
					"Failed to clean staging rows after upload cancellation",
				);
			}
			throw new AppError(409, "Import was cancelled during upload", "CONFLICT");
		}
		const safeError = toSafeIngestError(err, totalRows + 1);
		if (safeError.status >= 500) {
			logger.error(
				{
					importId: params.importId,
					reportId: params.reportId,
					workspaceId: workspace.id,
					err: err instanceof Error ? err.message : "Unknown ingest error",
				},
				"Report CSV ingest failed",
			);
		}

		try {
			await db.$executeRaw(
				Prisma.sql`DELETE FROM "report_import_row" WHERE "importId" = ${params.importId}::uuid`,
			);
			await db.$executeRaw(
				Prisma.sql`
					UPDATE "report_import"
					SET
						"status" = 'FAILED'::"ReportImportStatus",
						"phase" = 'FAILED',
						"totalRows" = ${totalRows},
						"processedRows" = ${totalRows},
						"invalidRows" = ${invalidRows},
						"errorSamples" = ${JSON.stringify(errorSamples)}::jsonb,
						"errorCounts" = ${JSON.stringify(errorCounts)}::jsonb,
						"failureCode" = ${safeError.code},
						"failureMessage" = ${safeError.message},
						"finishedAt" = now(),
						"updatedAt" = now()
					WHERE "id" = ${params.importId}::uuid
						AND "status" = 'UPLOADING'::"ReportImportStatus"
				`,
			);
		} catch (cleanupErr) {
			logger.error(
				{
					importId: params.importId,
					err:
						cleanupErr instanceof Error ? cleanupErr.message : "Cleanup error",
				},
				"Failed to mark report import as FAILED after ingest error",
			);
		}

		throw safeError;
	} finally {
		activeIngests.delete(params.importId);
		activeIngestProgress.delete(params.importId);
		controller.signal.removeEventListener("abort", onCancelAbort);
		params.stream.off("aborted", onAborted);
		params.stream.off("end", onEnd);
		params.stream.off("close", onClose);
		params.stream.unpipe(guard);
		guard.destroy();
		parser.destroy();
		resolveDone();
	}
}

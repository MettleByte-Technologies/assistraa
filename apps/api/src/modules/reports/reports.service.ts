import type {
	CreateReportImportInput,
	CreateReportInput,
	Paginated,
	ReportDto,
	ReportImportDto,
	ReportImportErrorSample,
	ReportImportStatus,
	ReportListItemDto,
	ReportListQuery,
	ReportStatus,
} from "@workspace/shared";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	escapeLikePattern,
	resolveWorkspaceCatalogAccess,
} from "../catalog/catalog-lookup";
import { toSafeInt } from "./reports.costs";
import { abortActiveIngest, getLiveIngestProgress } from "./reports.ingest";

export interface ReportRow {
	id: string;
	workspaceId: string;
	name: string;
	salesChannel: "AMAZON" | "SHOPIFY" | "WALMART";
	dateFrom: Date;
	dateTo: Date;
	status: ReportStatus;
	createdById: string;
	createdAt: Date;
	updatedAt: Date;
}

export interface ReportImportRowRecord {
	id: string;
	reportId: string;
	workspaceId: string;
	status: ReportImportStatus;
	phase: string;
	totalRows: number;
	processedRows: number;
	invalidRows: number;
	duplicateInFileRows: number;
	duplicateExistingRows: number;
	skippedRows: number;
	importedRows: number;
	blankSkuRows: number;
	createdProducts: number;
	createdVariants: number;
	fulfillmentFallbackRows: number;
	multiPriceSkus: number;
	statusCounts: unknown;
	errorSamples: unknown;
	errorCounts: unknown;
	failureCode: string | null;
	failureMessage: string | null;
	startedAt: Date;
	finishedAt: Date | null;
	updatedAt: Date;
}

function formatDateOnly(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function parseIsoDateUtc(raw: string): Date {
	const [y, m, d] = raw.split("-").map(Number);
	return new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
}

export function toReportDto(
	row: ReportRow & {
		imports?: Array<{ id: string; status: ReportImportStatus }>;
	},
): ReportDto {
	const latest = row.imports?.[0];
	return {
		id: row.id,
		workspaceId: row.workspaceId,
		name: row.name,
		salesChannel: row.salesChannel,
		dateFrom: formatDateOnly(row.dateFrom),
		dateTo: formatDateOnly(row.dateTo),
		status: row.status,
		createdById: row.createdById,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
		latestImport: latest ? { id: latest.id, status: latest.status } : null,
	};
}

export function toReportImportDto(row: ReportImportRowRecord): ReportImportDto {
	return {
		id: row.id,
		reportId: row.reportId,
		workspaceId: row.workspaceId,
		status: row.status,
		phase: row.phase,
		totalRows: row.totalRows,
		processedRows: row.processedRows,
		invalidRows: row.invalidRows,
		duplicateInFileRows: row.duplicateInFileRows,
		duplicateExistingRows: row.duplicateExistingRows,
		skippedRows: row.skippedRows,
		importedRows: row.importedRows,
		blankSkuRows: row.blankSkuRows,
		createdProducts: row.createdProducts,
		createdVariants: row.createdVariants,
		fulfillmentFallbackRows: row.fulfillmentFallbackRows,
		multiPriceSkus: row.multiPriceSkus,
		statusCounts: (row.statusCounts ?? {}) as Record<string, number>,
		errorSamples: (row.errorSamples ?? []) as ReportImportErrorSample[],
		errorCounts: (row.errorCounts ?? {}) as Record<string, number>,
		failureCode: row.failureCode,
		failureMessage: row.failureMessage,
		startedAt: row.startedAt.toISOString(),
		finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
		updatedAt: row.updatedAt.toISOString(),
	};
}

const reportSelect = {
	id: true,
	workspaceId: true,
	name: true,
	salesChannel: true,
	dateFrom: true,
	dateTo: true,
	status: true,
	createdById: true,
	createdAt: true,
	updatedAt: true,
} as const;

export const reportImportSelect = {
	id: true,
	reportId: true,
	workspaceId: true,
	status: true,
	phase: true,
	totalRows: true,
	processedRows: true,
	invalidRows: true,
	duplicateInFileRows: true,
	duplicateExistingRows: true,
	skippedRows: true,
	importedRows: true,
	blankSkuRows: true,
	createdProducts: true,
	createdVariants: true,
	fulfillmentFallbackRows: true,
	multiPriceSkus: true,
	statusCounts: true,
	errorSamples: true,
	errorCounts: true,
	failureCode: true,
	failureMessage: true,
	startedAt: true,
	finishedAt: true,
	updatedAt: true,
} as const;

export async function createReport(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		input: CreateReportInput;
	},
): Promise<ReportDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const created = await db.report.create({
		data: {
			workspaceId: workspace.id,
			name: params.input.name,
			salesChannel: params.input.salesChannel,
			dateFrom: parseIsoDateUtc(params.input.dateFrom),
			dateTo: parseIsoDateUtc(params.input.dateTo),
			status: "DRAFT",
			createdById: params.userId,
		},
		select: reportSelect,
	});

	return toReportDto(created);
}

const reportListSelect = {
	id: true,
	name: true,
	salesChannel: true,
	dateFrom: true,
	dateTo: true,
	status: true,
	createdAt: true,
	totalSalesCents: true,
	reimbursementsCents: true,
	totalIncomeCents: true,
	operatingExpenseCents: true,
	fixedExpensesCents: true,
	totalCostCents: true,
	netProfitCents: true,
	netProfitPercentHundredths: true,
} as const;

export async function listReports(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		query: ReportListQuery;
	},
): Promise<Paginated<ReportListItemDto>> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const {
		page,
		pageSize,
		search,
		salesChannel,
		rangeFrom,
		rangeTo,
		sortBy,
		sortDir,
	} = params.query;

	const where: Prisma.ReportWhereInput = {
		workspaceId: workspace.id,
		...(search
			? {
					name: {
						contains: escapeLikePattern(search),
						mode: "insensitive",
					},
				}
			: {}),
		...(salesChannel ? { salesChannel } : {}),
		...(rangeFrom && rangeTo
			? {
					dateFrom: { lte: parseIsoDateUtc(rangeTo) },
					dateTo: { gte: parseIsoDateUtc(rangeFrom) },
				}
			: {}),
	};

	const primaryOrderBy: Prisma.ReportOrderByWithRelationInput =
		sortBy === "name" ? { name: sortDir } : { createdAt: sortDir };

	const [rows, total] = await Promise.all([
		db.report.findMany({
			where,
			select: reportListSelect,
			orderBy: [primaryOrderBy, { id: sortDir }],
			skip: (page - 1) * pageSize,
			take: pageSize,
		}),
		db.report.count({ where }),
	]);

	return {
		items: rows.map((row) => ({
			id: row.id,
			name: row.name,
			salesChannel: row.salesChannel,
			dateFrom: formatDateOnly(row.dateFrom),
			dateTo: formatDateOnly(row.dateTo),
			status: row.status,
			createdAt: row.createdAt.toISOString(),
			totals:
				row.status === "DONE" &&
				row.totalSalesCents !== null &&
				row.reimbursementsCents !== null &&
				row.totalIncomeCents !== null &&
				row.operatingExpenseCents !== null &&
				row.fixedExpensesCents !== null &&
				row.totalCostCents !== null &&
				row.netProfitCents !== null
					? {
							totalSales: toSafeInt(row.totalSalesCents),
							reimbursements: toSafeInt(row.reimbursementsCents),
							totalIncome: toSafeInt(row.totalIncomeCents),
							operatingExpense: toSafeInt(row.operatingExpenseCents),
							fixedExpenses: toSafeInt(row.fixedExpensesCents),
							totalCost: toSafeInt(row.totalCostCents),
							netProfit: toSafeInt(row.netProfitCents),
							netProfitPercent:
								row.netProfitPercentHundredths !== null
									? toSafeInt(row.netProfitPercentHundredths) / 100
									: null,
						}
					: null,
		})),
		page,
		pageSize,
		total,
	};
}

export async function getReport(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<ReportDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const report = await db.report.findFirst({
		where: { id: params.reportId, workspaceId: workspace.id },
		select: {
			...reportSelect,
			imports: {
				orderBy: [{ startedAt: "desc" }, { id: "desc" }],
				take: 1,
				select: { id: true, status: true },
			},
		},
	});

	if (!report) {
		throw new AppError(404, "Report not found");
	}

	return toReportDto(report);
}

export async function createReportImport(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		input: CreateReportImportInput;
	},
): Promise<ReportImportDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const created = await db.$transaction(async (tx) => {
		const [report] = await tx.$queryRaw<
			Array<{ id: string; status: ReportStatus }>
		>(
			Prisma.sql`SELECT "id", "status" FROM "report" WHERE "id" = ${params.reportId}::uuid AND "workspaceId" = ${workspace.id}::uuid FOR UPDATE`,
		);

		if (!report) {
			throw new AppError(404, "Report not found");
		}
		if (report.status !== "DRAFT") {
			throw new AppError(
				409,
				"Imports are only allowed on DRAFT reports",
				"CONFLICT",
			);
		}

		const existingActive = await tx.reportImport.findFirst({
			where: {
				reportId: report.id,
				workspaceId: workspace.id,
				status: { notIn: ["FAILED", "CANCELLED"] },
			},
			select: { id: true },
		});

		if (existingActive) {
			throw new AppError(
				409,
				"Report already has an active or completed import",
				"CONFLICT",
			);
		}

		return tx.reportImport.create({
			data: {
				reportId: report.id,
				workspaceId: workspace.id,
				createdById: params.userId,
				status: "UPLOADING",
				phase: "UPLOADING",
				mapping: params.input.mapping,
			},
			select: reportImportSelect,
		});
	});

	return toReportImportDto(created);
}

export async function getReportImport(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		importId: string;
	},
): Promise<ReportImportDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const row = await db.reportImport.findFirst({
		where: {
			id: params.importId,
			reportId: params.reportId,
			workspaceId: workspace.id,
		},
		select: reportImportSelect,
	});

	if (!row) {
		throw new AppError(404, "Report import not found");
	}

	const dto = toReportImportDto(row);
	if (dto.status === "UPLOADING") {
		const live = getLiveIngestProgress(dto.id);
		if (live) {
			dto.processedRows = Math.max(dto.processedRows, live.processedRows);
			dto.processedBytes = live.processedBytes;
			if (live.totalBytes !== undefined) {
				dto.totalBytes = live.totalBytes;
			}
		}
	}
	return dto;
}

const CANCELLABLE_STATUSES = new Set<ReportImportStatus>([
	"UPLOADING",
	"NEEDS_SKUS",
	"READY",
	"FAILED",
]);

export async function cancelReportImport(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		importId: string;
	},
): Promise<ReportImportDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const cancelled = await db.$transaction(async (tx) => {
		const [existing] = await tx.$queryRaw<
			Array<{ id: string; status: ReportImportStatus }>
		>(
			Prisma.sql`SELECT "id", "status" FROM "report_import" WHERE "id" = ${params.importId}::uuid AND "reportId" = ${params.reportId}::uuid AND "workspaceId" = ${workspace.id}::uuid FOR UPDATE`,
		);

		if (!existing) {
			throw new AppError(404, "Report import not found");
		}
		if (!CANCELLABLE_STATUSES.has(existing.status)) {
			throw new AppError(
				409,
				`Import cannot be cancelled in ${existing.status} state`,
				"CONFLICT",
			);
		}

		return tx.reportImport.update({
			where: { id: existing.id },
			data: {
				status: "CANCELLED",
				phase: "CANCELLED",
				finishedAt: new Date(),
			},
			select: reportImportSelect,
		});
	});

	await abortActiveIngest(cancelled.id);
	await db.$executeRaw(
		Prisma.sql`DELETE FROM "report_import_row" WHERE "importId" = ${cancelled.id}::uuid`,
	);

	return toReportImportDto(cancelled);
}

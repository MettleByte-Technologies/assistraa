import type {
	CreateReportImportInput,
	CreateReportInput,
	ReportDto,
	ReportImportDto,
	ReportImportErrorSample,
	ReportImportStatus,
	ReportStatus,
} from "@workspace/shared";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import { resolveWorkspaceCatalogAccess } from "../catalog/catalog-lookup";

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

export function toReportDto(row: ReportRow): ReportDto {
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
		select: reportSelect,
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

	return toReportImportDto(row);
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

	const updated = await db.$transaction(async (tx) => {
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

		await tx.$executeRaw(
			Prisma.sql`DELETE FROM "report_import_row" WHERE "importId" = ${existing.id}::uuid`,
		);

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

	return toReportImportDto(updated);
}

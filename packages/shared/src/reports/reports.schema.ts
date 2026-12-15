import { z } from "zod";
import {
	type SalesChannel,
	salesChannelSchema,
} from "../ecommerce/ecommerce.enums";
import { moneyCentsSchema } from "../ecommerce/ecommerce.schema";
import type { ReportImportStatus, ReportStatus } from "./reports.enums";

export const REPORT_MAX_LINE_QUANTITY = 100_000;
export const REPORT_MAX_FIXED_EXPENSES = 100;
export const REPORT_MAX_IMPORT_COLUMNS = 50;

export const reportLineQuantitySchema = z
	.number()
	.int()
	.min(1)
	.max(REPORT_MAX_LINE_QUANTITY);

export const reportFixedExpenseInputSchema = z.object({
	name: z.string().trim().min(1).max(100),
	amount: moneyCentsSchema,
});

export type ReportFixedExpenseInput = z.infer<
	typeof reportFixedExpenseInputSchema
>;

export const reportSummaryInputSchema = z.object({
	canadaProfits: moneyCentsSchema.default(0),
	reimbursementsInput: moneyCentsSchema.default(0),
	fixedExpenses: z
		.array(reportFixedExpenseInputSchema)
		.max(REPORT_MAX_FIXED_EXPENSES)
		.default([]),
});

export type ReportSummaryInput = z.infer<typeof reportSummaryInputSchema>;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoCalendarDate(raw: string): boolean {
	if (!ISO_DATE_REGEX.test(raw)) return false;
	const [yStr, mStr, dStr] = raw.split("-");
	const year = Number(yStr);
	const month = Number(mStr);
	const day = Number(dStr);
	if (month < 1 || month > 12 || day < 1 || day > 31) return false;
	const dt = new Date(Date.UTC(year, month - 1, day));
	return (
		dt.getUTCFullYear() === year &&
		dt.getUTCMonth() === month - 1 &&
		dt.getUTCDate() === day
	);
}

const isoDateSchema = z
	.string()
	.trim()
	.refine(isValidIsoCalendarDate, "Enter a valid YYYY-MM-DD date");

export const createReportSchema = z
	.object({
		name: z.string().trim().min(1).max(150),
		salesChannel: salesChannelSchema,
		dateFrom: isoDateSchema,
		dateTo: isoDateSchema,
	})
	.refine((data) => data.dateFrom <= data.dateTo, {
		message: "dateFrom must be on or before dateTo",
		path: ["dateTo"],
	});

export type CreateReportInput = z.infer<typeof createReportSchema>;

const columnIndexSchema = z
	.number()
	.int()
	.min(0)
	.max(REPORT_MAX_IMPORT_COLUMNS - 1);

export const reportImportMappingSchema = z
	.object({
		orderId: columnIndexSchema,
		orderDate: columnIndexSchema,
		productName: columnIndexSchema,
		quantity: columnIndexSchema,
		itemPrice: columnIndexSchema,
		orderStatus: columnIndexSchema.optional(),
		asin: columnIndexSchema.optional(),
		discount: columnIndexSchema.optional(),
		walmartIncentive: columnIndexSchema.optional(),
		variantName: columnIndexSchema.optional(),
		variantType: columnIndexSchema.optional(),
		sku: columnIndexSchema.optional(),
		fulfillmentType: columnIndexSchema.optional(),
	})
	.superRefine((mapping, ctx) => {
		const seen = new Map<number, string>();
		for (const [field, idx] of Object.entries(mapping)) {
			if (idx === undefined) continue;
			const prev = seen.get(idx);
			if (prev !== undefined) {
				ctx.addIssue({
					code: "custom",
					path: [field],
					message: `Column index ${idx} is already mapped to ${prev}`,
				});
			} else {
				seen.set(idx, field);
			}
		}
	});

export type ReportImportMapping = z.infer<typeof reportImportMappingSchema>;

export const createReportImportSchema = z.object({
	mapping: reportImportMappingSchema,
});

export type CreateReportImportInput = z.infer<typeof createReportImportSchema>;

export const missingSkuUpdateItemSchema = z.object({
	groupKey: z.string().trim().min(1).max(500),
	sku: z
		.string()
		.trim()
		.min(1)
		.max(64)
		.refine((s) => !/\s/.test(s), "SKU cannot contain whitespace"),
});

export const missingSkuUpdateSchema = z.object({
	items: z.array(missingSkuUpdateItemSchema).min(1).max(200),
});

export type MissingSkuUpdateInput = z.infer<typeof missingSkuUpdateSchema>;

export interface ReportDto {
	id: string;
	workspaceId: string;
	name: string;
	salesChannel: SalesChannel;
	dateFrom: string;
	dateTo: string;
	status: ReportStatus;
	createdById: string;
	createdAt: string;
	updatedAt: string;
}

export interface ReportImportErrorSample {
	row: number;
	field: string;
	code: string;
}

export interface ReportImportDto {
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
	statusCounts: Record<string, number>;
	errorSamples: ReportImportErrorSample[];
	errorCounts: Record<string, number>;
	failureCode: string | null;
	failureMessage: string | null;
	startedAt: string;
	finishedAt: string | null;
	updatedAt: string;
}

export interface MissingSkuGroupDto {
	groupKey: string;
	productName: string;
	variantName: string | null;
	variantType: string | null;
	rowCount: number;
}

export interface MissingSkuListResponseDto {
	items: MissingSkuGroupDto[];
	nextCursor: string | null;
}

export interface MissingSkuUpdateResponseDto {
	updatedRows: number;
	remainingBlankSkuRows: number;
	status: ReportImportStatus;
}

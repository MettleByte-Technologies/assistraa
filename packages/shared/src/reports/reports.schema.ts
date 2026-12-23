import { z } from "zod";
import { paginationQuerySchema } from "../api/pagination";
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
	latestImport: {
		id: string;
		status: ReportImportStatus;
	} | null;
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
	processedBytes?: number;
	totalBytes?: number;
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
	warnings: string[];
}

export const REPORT_SORT_FIELDS = ["createdAt", "name"] as const;
export type ReportSortField = (typeof REPORT_SORT_FIELDS)[number];

const optionalNonEmptyString = <T extends z.ZodTypeAny>(schema: T) =>
	z.preprocess(
		(val) => (val === "" || val === undefined ? undefined : val),
		schema.optional(),
	);

export const reportListQuerySchema = paginationQuerySchema
	.extend({
		search: optionalNonEmptyString(z.string().trim().max(100)),
		salesChannel: optionalNonEmptyString(salesChannelSchema),
		rangeFrom: optionalNonEmptyString(isoDateSchema),
		rangeTo: optionalNonEmptyString(isoDateSchema),
		sortBy: z.enum(REPORT_SORT_FIELDS).default("createdAt"),
		sortDir: z.enum(["asc", "desc"]).default("desc"),
	})
	.superRefine((data, ctx) => {
		const hasFrom = data.rangeFrom !== undefined;
		const hasTo = data.rangeTo !== undefined;
		if (hasFrom !== hasTo) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "Both rangeFrom and rangeTo must be provided together",
				path: [hasFrom ? "rangeTo" : "rangeFrom"],
			});
			return;
		}
		if (
			data.rangeFrom !== undefined &&
			data.rangeTo !== undefined &&
			data.rangeFrom > data.rangeTo
		) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "rangeFrom must be on or before rangeTo",
				path: ["rangeTo"],
			});
		}
	});

export type ReportListQuery = z.infer<typeof reportListQuerySchema>;

export interface ReportTotalsDto {
	totalSales: number;
	reimbursements: number;
	totalIncome: number;
	operatingExpense: number;
	fixedExpenses: number;
	totalCost: number;
	netProfit: number;
	netProfitPercent: number | null;
}

export interface ReportListItemDto {
	id: string;
	name: string;
	salesChannel: SalesChannel;
	dateFrom: string;
	dateTo: string;
	status: ReportStatus;
	createdAt: string;
	totals: ReportTotalsDto | null;
}

export const REPORT_ORDER_SORT_FIELDS = [
	"orderDate",
	"orderId",
	"status",
	"productName",
] as const;
export type ReportOrderSortField = (typeof REPORT_ORDER_SORT_FIELDS)[number];

export const reportOrdersQuerySchema = paginationQuerySchema
	.extend({
		search: optionalNonEmptyString(z.string().trim().max(100)),
		status: z.preprocess((val) => {
			if (val === undefined || val === "") return undefined;
			const arr = Array.isArray(val) ? val : [val];
			const normalized = arr
				.map((item) => String(item).trim().toLowerCase())
				.filter((item) => item.length > 0);
			return normalized.length > 0 ? normalized : undefined;
		}, z.array(z.string().max(100)).max(20).optional()),
		orderDateFrom: optionalNonEmptyString(isoDateSchema),
		orderDateTo: optionalNonEmptyString(isoDateSchema),
		sortBy: z.enum(REPORT_ORDER_SORT_FIELDS).default("orderDate"),
		sortDir: z.enum(["asc", "desc"]).default("desc"),
	})
	.superRefine((data, ctx) => {
		const hasFrom = data.orderDateFrom !== undefined;
		const hasTo = data.orderDateTo !== undefined;
		if (hasFrom !== hasTo) {
			ctx.addIssue({
				code: "custom",
				message: "Both orderDateFrom and orderDateTo must be provided together",
				path: [hasFrom ? "orderDateTo" : "orderDateFrom"],
			});
			return;
		}
		if (
			data.orderDateFrom !== undefined &&
			data.orderDateTo !== undefined &&
			data.orderDateFrom > data.orderDateTo
		) {
			ctx.addIssue({
				code: "custom",
				message: "orderDateFrom must be on or before orderDateTo",
				path: ["orderDateTo"],
			});
		}
	});

export type ReportOrdersQuery = z.infer<typeof reportOrdersQuerySchema>;

export interface ReportOrderLineDto {
	id: string;
	orderId: string;
	orderDate: string;
	status: string;
	productName: string;
	variantName: string | null;
	sku: string;
	quantity: number;
	priceCents: number;
	sellingPriceCents: number;
	discountCents: number;
	incentiveCents: number;
	lineSalesCents: number;
	unitTotalCostCents: number;
	lineCostCents: number;
	cogsMissing: boolean;
}

export interface ReportStatusBreakdownItemDto {
	status: string;
	statusKey: string;
	lineCount: number;
}

export interface ReportOrdersSummaryDto {
	totalLines: number;
	totalOrders: number;
	totalUnits: number;
	totalSales: number;
	cancelledLines: number;
	cancelledSales: number;
	uniqueSkus: number;
	missingCostVariants: number;
	statusBreakdown: ReportStatusBreakdownItemDto[];
}

export const REPORT_COST_SORT_FIELDS = ["productName", "sku", "units"] as const;
export type ReportCostSortField = (typeof REPORT_COST_SORT_FIELDS)[number];

export const reportCostsQuerySchema = paginationQuerySchema.extend({
	search: optionalNonEmptyString(z.string().trim().max(100)),
	missingOnly: z.preprocess((val) => {
		if (val === "true" || val === true) return true;
		if (val === "false" || val === false || val === "" || val === undefined) {
			return false;
		}
		return val;
	}, z.boolean().default(false)),
	sortBy: z.enum(REPORT_COST_SORT_FIELDS).default("productName"),
	sortDir: z.enum(["asc", "desc"]).default("asc"),
});

export type ReportCostsQuery = z.infer<typeof reportCostsQuerySchema>;

export const patchReportVariantCostSchema = z
	.object({
		cogs: moneyCentsSchema.optional(),
		prepAndLabel: moneyCentsSchema.optional(),
		channelInbound: moneyCentsSchema.optional(),
		shippingCost: moneyCentsSchema.optional(),
		inboundWarehouse: moneyCentsSchema.optional(),
		otherCosts: moneyCentsSchema.optional(),
	})
	.strict()
	.refine(
		(data) => Object.values(data).some((v) => v !== undefined),
		"At least one cost field must be provided",
	);

export type PatchReportVariantCostInput = z.infer<
	typeof patchReportVariantCostSchema
>;

export interface ReportVariantCostDto {
	variantId: string;
	productName: string;
	variantName: string | null;
	sku: string;
	units: number;
	salesPriceCents: number;
	cogs: number;
	prepAndLabel: number;
	channelInbound: number;
	shippingCost: number;
	inboundWarehouse: number;
	otherCosts: number;
	sellerFeeCents: number;
	unitTotalCostCents: number;
	cogsMissing: boolean;
}

export interface ReportCostsSummaryDto {
	totalVariants: number;
	missingCogsVariants: number;
	totalCostCents: number;
}

export const createReportFixedExpenseSchema =
	reportFixedExpenseInputSchema.strict();

export type CreateReportFixedExpenseInput = z.infer<
	typeof createReportFixedExpenseSchema
>;

export const updateReportFixedExpenseSchema = reportFixedExpenseInputSchema
	.partial()
	.strict()
	.refine(
		(data) => data.name !== undefined || data.amount !== undefined,
		"At least one field must be provided",
	);

export type UpdateReportFixedExpenseInput = z.infer<
	typeof updateReportFixedExpenseSchema
>;

export const patchReportSummaryInputsSchema = z
	.object({
		canadaProfitsCents: moneyCentsSchema.optional(),
		reimbursementsInputCents: moneyCentsSchema.optional(),
	})
	.strict()
	.refine(
		(data) =>
			data.canadaProfitsCents !== undefined ||
			data.reimbursementsInputCents !== undefined,
		"At least one summary input must be provided",
	);

export type PatchReportSummaryInputsInput = z.infer<
	typeof patchReportSummaryInputsSchema
>;

export interface ReportFixedExpenseDto {
	id: string;
	reportId: string;
	name: string;
	amountCents: number;
	createdAt: string;
	updatedAt: string;
}

export interface ReportSummaryDto {
	totals: ReportTotalsDto;
	canadaProfitsCents: number;
	reimbursementsInputCents: number;
	fixedExpenses: ReportFixedExpenseDto[];
	doneAt: string | null;
}

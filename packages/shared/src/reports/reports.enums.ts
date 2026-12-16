import { z } from "zod";

export const REPORT_STATUSES = ["DRAFT", "DONE"] as const;
export const reportStatusSchema = z.enum(REPORT_STATUSES);
export type ReportStatus = z.infer<typeof reportStatusSchema>;

export const REPORT_IMPORT_STATUSES = [
	"UPLOADING",
	"NEEDS_SKUS",
	"READY",
	"FINALIZING",
	"COMPLETED",
	"FAILED",
	"CANCELLED",
] as const;
export const reportImportStatusSchema = z.enum(REPORT_IMPORT_STATUSES);
export type ReportImportStatus = z.infer<typeof reportImportStatusSchema>;

export const REPORT_IMPORT_ROW_STATES = ["OK", "SKIPPED", "DUPLICATE"] as const;
export const reportImportRowStateSchema = z.enum(REPORT_IMPORT_ROW_STATES);
export type ReportImportRowState = z.infer<typeof reportImportRowStateSchema>;

export const REPORT_IMPORT_LIMITS = {
	maxFileBytes: 52_428_800,
	maxRows: 200_000,
} as const;

export const REPORT_FINALIZE_PHASES = [
	"DEDUPING",
	"ENSURING_LOOKUPS",
	"MATCHING_VARIANTS",
	"CREATING_PRODUCTS",
	"CREATING_VARIANTS",
	"COPYING_COSTS",
	"INSERTING_ORDER_LINES",
	"COMPLETED",
] as const;

export type ReportFinalizePhase = (typeof REPORT_FINALIZE_PHASES)[number];

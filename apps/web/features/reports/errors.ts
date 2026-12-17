import { toApiError } from "@/lib/axios";
import {
	REPORT_COST_PATCH_ERROR_LABELS,
	REPORT_FAILURE_CODE_LABELS,
	REPORT_ORDER_DELETE_ERROR_LABELS,
	REPORT_SUMMARY_ERROR_LABELS,
} from "./labels";

export type ReportApiError =
	| {
			kind: "validation";
			code?: string;
			fieldErrors: Partial<Record<string, string>>;
			userMessage: string;
	  }
	| {
			kind: "conflict";
			code?: string;
			userMessage: string;
	  }
	| {
			kind: "payload_too_large";
			code?: string;
			userMessage: string;
	  }
	| {
			kind: "rate_limit";
			code?: string;
			userMessage: string;
	  }
	| {
			kind: "forbidden";
			code?: string;
			userMessage: string;
	  }
	| {
			kind: "not_found";
			code?: string;
			userMessage: string;
	  }
	| {
			kind: "generic";
			code?: string;
			userMessage: string;
	  };

/** Maps API errors to safe, typed client errors without exposing raw server text. */
export function toReportApiError(error: unknown): ReportApiError {
	const apiError = toApiError(error);
	const code = apiError.code;

	if (apiError.status === 413 || code === "PAYLOAD_TOO_LARGE") {
		return {
			kind: "payload_too_large",
			code,
			userMessage:
				REPORT_FAILURE_CODE_LABELS.PAYLOAD_TOO_LARGE ??
				"The uploaded file exceeds the 50 MB limit.",
		};
	}

	if (apiError.status === 409) {
		return {
			kind: "conflict",
			code,
			userMessage:
				REPORT_FAILURE_CODE_LABELS.CONFLICT ??
				"This report cannot be modified in its current state.",
		};
	}

	if (apiError.status === 403) {
		return {
			kind: "forbidden",
			code,
			userMessage: "You do not have permission to access reports.",
		};
	}

	if (apiError.status === 404) {
		return {
			kind: "not_found",
			code,
			userMessage: "This report or import could not be found.",
		};
	}

	if (apiError.status === 429) {
		return {
			kind: "rate_limit",
			code,
			userMessage: "Too many requests. Please wait a moment and try again.",
		};
	}

	if (apiError.status === 400) {
		if (code && code in REPORT_FAILURE_CODE_LABELS) {
			return {
				kind: "validation",
				code,
				fieldErrors: {},
				userMessage:
					REPORT_FAILURE_CODE_LABELS[code] ?? "Please check your file.",
			};
		}

		const fieldErrors: Partial<Record<string, string>> = {};
		if (apiError.issues && apiError.issues.length > 0) {
			for (const issue of apiError.issues) {
				const field = issue.path[0];
				if (typeof field === "string" && !fieldErrors[field]) {
					fieldErrors[field] = "Please check this value.";
				}
			}
		} else if (typeof apiError.details?.field === "string") {
			fieldErrors[apiError.details.field] = "Please check this value.";
		}

		if (Object.keys(fieldErrors).length > 0) {
			return {
				kind: "validation",
				code,
				fieldErrors,
				userMessage: "Please review the highlighted fields and try again.",
			};
		}

		return {
			kind: "validation",
			code,
			fieldErrors: {},
			userMessage: "Please check your input and try again.",
		};
	}

	return {
		kind: "generic",
		code,
		userMessage: "Something went wrong. Please try again.",
	};
}

export function toDeleteOrderLineError(
	error: unknown,
	context?: { isDone?: boolean },
): string {
	const mapped = toReportApiError(error);
	if (mapped.kind === "not_found") {
		return REPORT_ORDER_DELETE_ERROR_LABELS.NOT_FOUND;
	}
	if (mapped.kind === "conflict") {
		return context?.isDone
			? REPORT_ORDER_DELETE_ERROR_LABELS.REPORT_DONE
			: REPORT_ORDER_DELETE_ERROR_LABELS.NOT_COMPLETED;
	}
	return mapped.userMessage;
}

export function toPatchReportCostError(
	error: unknown,
	context?: { isDone?: boolean },
): string {
	const mapped = toReportApiError(error);
	if (mapped.kind === "not_found") {
		return REPORT_COST_PATCH_ERROR_LABELS.NOT_FOUND;
	}
	if (mapped.kind === "conflict") {
		return context?.isDone
			? REPORT_COST_PATCH_ERROR_LABELS.REPORT_DONE
			: REPORT_COST_PATCH_ERROR_LABELS.NOT_COMPLETED;
	}
	if (mapped.kind === "validation") {
		return REPORT_COST_PATCH_ERROR_LABELS.INVALID_AMOUNT;
	}
	if (mapped.kind === "rate_limit") {
		return REPORT_COST_PATCH_ERROR_LABELS.RATE_LIMIT;
	}
	return mapped.userMessage;
}

export function toReportSummaryMutationError(
	error: unknown,
	context?: {
		isDone?: boolean;
		hasNoLines?: boolean;
		action?: "delete" | "complete";
	},
): string {
	const mapped = toReportApiError(error);
	if (mapped.kind === "not_found") {
		return REPORT_SUMMARY_ERROR_LABELS.NOT_FOUND;
	}
	if (mapped.kind === "rate_limit") {
		return REPORT_SUMMARY_ERROR_LABELS.RATE_LIMIT;
	}
	if (mapped.kind === "validation") {
		if (mapped.code === "MAX_FIXED_EXPENSES") {
			return REPORT_SUMMARY_ERROR_LABELS.MAX_FIXED_EXPENSES;
		}
		return REPORT_SUMMARY_ERROR_LABELS.VALIDATION;
	}
	if (mapped.kind === "conflict") {
		if (context?.action === "delete") {
			return REPORT_SUMMARY_ERROR_LABELS.DELETE_IMPORT_RUNNING;
		}
		if (context?.action === "complete" && context.hasNoLines) {
			return REPORT_SUMMARY_ERROR_LABELS.NO_ORDER_LINES;
		}
		return context?.isDone
			? REPORT_SUMMARY_ERROR_LABELS.REPORT_DONE
			: REPORT_SUMMARY_ERROR_LABELS.NOT_COMPLETED;
	}
	return mapped.userMessage;
}

export function toReportExportError(error: unknown): string {
	const mapped = toReportApiError(error);
	if (mapped.kind === "conflict") {
		return "Save the report to export it.";
	}
	if (mapped.kind === "not_found") {
		return "This report could not be found.";
	}
	if (mapped.kind === "rate_limit") {
		return "Too many exports, try again in a minute.";
	}
	if (mapped.kind === "forbidden") {
		return "You do not have permission to export reports.";
	}
	return "Unable to export this report. Please try again.";
}

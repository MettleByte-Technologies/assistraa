import { toApiError } from "@/lib/axios";

export type MarginApiError =
	| { kind: "validation"; field?: string; userMessage: string }
	| { kind: "forbidden"; userMessage: string }
	| { kind: "not_found"; userMessage: string }
	| { kind: "conflict"; userMessage: string }
	| { kind: "generic"; userMessage: string };

/** Maps API errors to safe, typed client errors without exposing raw server text. */
export function toMarginApiError(error: unknown): MarginApiError {
	const apiError = toApiError(error);

	if (apiError.status === 400) {
		return {
			kind: "validation",
			field:
				typeof apiError.details?.field === "string"
					? apiError.details.field
					: undefined,
			userMessage: "Please check the value and try again.",
		};
	}

	if (apiError.status === 403) {
		return {
			kind: "forbidden",
			userMessage: "You do not have permission to perform this action.",
		};
	}

	if (apiError.status === 404) {
		return {
			kind: "not_found",
			userMessage: "This variant could not be found.",
		};
	}

	if (apiError.status === 409) {
		return {
			kind: "conflict",
			userMessage: "A variant with this SKU already exists in this workspace.",
		};
	}

	if (apiError.status === 429) {
		return {
			kind: "generic",
			userMessage: "Too many requests. Please wait a moment and try again.",
		};
	}

	return {
		kind: "generic",
		userMessage: "Something went wrong. Please try again.",
	};
}

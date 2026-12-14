import { toApiError } from "@/lib/axios";

export type ProductApiError =
	| {
			kind: "validation";
			fieldErrors: Partial<Record<string, string>>;
			issues: Array<{ path: Array<string | number>; message: string }>;
			userMessage: string;
	  }
	| {
			kind: "conflict";
			field?: string;
			sku?: string;
			userMessage: string;
	  }
	| {
			kind: "forbidden";
			userMessage: string;
	  }
	| {
			kind: "not_found";
			userMessage: string;
	  }
	| {
			kind: "generic";
			userMessage: string;
	  };

/** Maps API errors to safe, typed client errors without exposing raw server text. */
export function toProductApiError(error: unknown): ProductApiError {
	const apiError = toApiError(error);

	if (apiError.status === 409) {
		const field =
			typeof apiError.details?.field === "string"
				? apiError.details.field
				: undefined;
		const sku =
			typeof apiError.details?.sku === "string"
				? apiError.details.sku
				: undefined;
		return {
			kind: "conflict",
			field,
			sku,
			userMessage: "A variant with this SKU already exists in this workspace.",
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
			userMessage: "This product could not be found.",
		};
	}

	if (apiError.status === 400) {
		const fieldErrors: Partial<Record<string, string>> = {};
		const issues: Array<{ path: Array<string | number>; message: string }> = [];

		if (apiError.issues && apiError.issues.length > 0) {
			for (const issue of apiError.issues) {
				issues.push({ path: issue.path, message: "Please check this value." });
				const field = issue.path[0];
				if (typeof field === "string" && !fieldErrors[field]) {
					fieldErrors[field] = "Please check this value.";
				}
			}
		} else if (typeof apiError.details?.field === "string") {
			const field = apiError.details.field;
			fieldErrors[field] = "Please check this value.";
			issues.push({ path: [field], message: "Please check this value." });
		}

		if (issues.length > 0) {
			return {
				kind: "validation",
				fieldErrors,
				issues,
				userMessage: "Please review the highlighted fields.",
			};
		}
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

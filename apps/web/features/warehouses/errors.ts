import { toApiError } from "@/lib/axios";

export interface WarehouseConflictDetails {
	id: string;
	name: string;
}

export type WarehouseApiError =
	| {
			kind: "validation";
			fieldErrors: Partial<Record<string, string>>;
			userMessage: string;
	  }
	| {
			kind: "conflict";
			details?: WarehouseConflictDetails;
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

function extractConflictDetails(
	details: Record<string, unknown> | undefined,
): WarehouseConflictDetails | undefined {
	if (
		details &&
		typeof details.id === "string" &&
		typeof details.name === "string"
	) {
		return { id: details.id, name: details.name };
	}
	return undefined;
}

/** Maps API errors to safe, typed client errors without exposing raw server text. */
export function toWarehouseApiError(error: unknown): WarehouseApiError {
	const apiError = toApiError(error);

	if (apiError.status === 409) {
		return {
			kind: "conflict",
			details: extractConflictDetails(apiError.details),
			userMessage: "A warehouse with this name already exists.",
		};
	}

	if (apiError.status === 404) {
		return {
			kind: "not_found",
			userMessage: "This warehouse could not be found.",
		};
	}

	if (
		apiError.status === 400 &&
		apiError.issues &&
		apiError.issues.length > 0
	) {
		const fieldErrors: Partial<Record<string, string>> = {};
		for (const issue of apiError.issues) {
			const field = issue.path[0];
			if (typeof field === "string" && !fieldErrors[field]) {
				fieldErrors[field] = "Please check this value.";
			}
		}
		return {
			kind: "validation",
			fieldErrors,
			userMessage: "Please review the highlighted fields.",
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

import { toApiError } from "@/lib/axios";

export function getPoErrorMessage(
	error: unknown,
	fallback = "Something went wrong. Please try again.",
): string {
	const apiError = toApiError(error);
	if (apiError.message && apiError.message.trim().length > 0) {
		return apiError.message;
	}
	return fallback;
}

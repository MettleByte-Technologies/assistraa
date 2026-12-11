import type {
	ApiErrorIssue,
	ApiErrorResponse,
	ApiSuccessResponse,
} from "@workspace/shared";
import axios, { type AxiosRequestConfig } from "axios";
import { env } from "./env";

export type { ApiErrorIssue };

export class ApiError extends Error {
	constructor(
		public readonly status: number,
		message: string,
		public readonly code?: string,
		public readonly issues?: ApiErrorIssue[],
		public readonly details?: Record<string, unknown>,
	) {
		super(message);
		this.name = "ApiError";
	}
}

interface LegacyErrorPayload {
	error?: string;
	message?: string;
	code?: string;
	issues?: ApiErrorIssue[];
}

function isApiSuccessResponse<T>(
	payload: unknown,
): payload is ApiSuccessResponse<T> {
	return (
		typeof payload === "object" &&
		payload !== null &&
		"success" in payload &&
		(payload as { success: unknown }).success === true &&
		"data" in payload
	);
}

function isApiErrorResponse(payload: unknown): payload is ApiErrorResponse {
	return (
		typeof payload === "object" &&
		payload !== null &&
		"success" in payload &&
		(payload as { success: unknown }).success === false &&
		"error" in payload &&
		typeof (payload as { error: unknown }).error === "object" &&
		(payload as { error: unknown }).error !== null
	);
}

function unwrapData<T>(payload: T | ApiSuccessResponse<T>): T {
	return isApiSuccessResponse<T>(payload) ? payload.data : payload;
}

export function toApiError(error: unknown): ApiError {
	if (error instanceof ApiError) {
		return error;
	}

	if (axios.isAxiosError(error)) {
		const status = error.response?.status ?? 500;
		const payload = error.response?.data as unknown;

		if (isApiErrorResponse(payload)) {
			return new ApiError(
				status,
				payload.error.message,
				payload.error.code,
				payload.error.issues,
				payload.error.details,
			);
		}

		const legacy = payload as LegacyErrorPayload | undefined;
		return new ApiError(
			status,
			legacy?.message ?? legacy?.error ?? error.message ?? "Request failed",
			legacy?.code,
			legacy?.issues,
		);
	}

	if (error instanceof Error) {
		return new ApiError(500, error.message);
	}

	return new ApiError(500, "An unexpected error occurred");
}

export const api = axios.create({
	baseURL: env.NEXT_PUBLIC_API_URL,
	withCredentials: true,
});

api.interceptors.response.use(
	(response) => response,
	(error: unknown) => Promise.reject(toApiError(error)),
);

export const http = {
	async get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
		const res = await api.get<T | ApiSuccessResponse<T>>(url, config);
		return unwrapData(res.data);
	},
	async post<T, B = unknown>(
		url: string,
		body?: B,
		config?: AxiosRequestConfig,
	): Promise<T> {
		const res = await api.post<T | ApiSuccessResponse<T>>(url, body, config);
		return unwrapData(res.data);
	},
	async put<T, B = unknown>(
		url: string,
		body?: B,
		config?: AxiosRequestConfig,
	): Promise<T> {
		const res = await api.put<T | ApiSuccessResponse<T>>(url, body, config);
		return unwrapData(res.data);
	},
	async patch<T, B = unknown>(
		url: string,
		body?: B,
		config?: AxiosRequestConfig,
	): Promise<T> {
		const res = await api.patch<T | ApiSuccessResponse<T>>(url, body, config);
		return unwrapData(res.data);
	},
	async delete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
		const res = await api.delete<T | ApiSuccessResponse<T>>(url, config);
		return unwrapData(res.data);
	},
};

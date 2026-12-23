import type {
	ApiErrorResponse,
	ApiSuccessResponse,
	CreateReportFixedExpenseInput,
	CreateReportImportInput,
	CreateReportInput,
	MissingSkuListResponseDto,
	MissingSkuUpdateInput,
	MissingSkuUpdateResponseDto,
	Paginated,
	PatchReportSummaryInputsInput,
	PatchReportVariantCostInput,
	ReportCostsQuery,
	ReportCostsSummaryDto,
	ReportDto,
	ReportFixedExpenseDto,
	ReportImportDto,
	ReportListItemDto,
	ReportListQuery,
	ReportOrderLineDto,
	ReportOrdersQuery,
	ReportOrdersSummaryDto,
	ReportSummaryDto,
	ReportVariantCostDto,
	UpdateReportFixedExpenseInput,
} from "@workspace/shared";
import { ApiError, http } from "@/lib/axios";
import { env } from "@/lib/env";

function basePath(workspaceId: string): string {
	return `/api/workspaces/${workspaceId}/reports`;
}

export function listReports(
	workspaceId: string,
	query: ReportListQuery,
): Promise<Paginated<ReportListItemDto>> {
	return http.get<Paginated<ReportListItemDto>>(basePath(workspaceId), {
		params: {
			page: query.page,
			pageSize: query.pageSize,
			sortBy: query.sortBy,
			sortDir: query.sortDir,
			...(query.search ? { search: query.search } : {}),
			...(query.salesChannel ? { salesChannel: query.salesChannel } : {}),
			...(query.rangeFrom ? { rangeFrom: query.rangeFrom } : {}),
			...(query.rangeTo ? { rangeTo: query.rangeTo } : {}),
		},
	});
}

export function createReport(
	workspaceId: string,
	input: CreateReportInput,
): Promise<ReportDto> {
	return http.post<ReportDto, CreateReportInput>(basePath(workspaceId), input);
}

export function getReport(
	workspaceId: string,
	reportId: string,
): Promise<ReportDto> {
	return http.get<ReportDto>(`${basePath(workspaceId)}/${reportId}`);
}

export function listReportOrders(
	workspaceId: string,
	reportId: string,
	query: ReportOrdersQuery,
): Promise<Paginated<ReportOrderLineDto>> {
	const searchParams = new URLSearchParams();
	searchParams.set("page", String(query.page));
	searchParams.set("pageSize", String(query.pageSize));
	searchParams.set("sortBy", query.sortBy);
	searchParams.set("sortDir", query.sortDir);
	if (query.search) searchParams.set("search", query.search);
	if (query.orderDateFrom)
		searchParams.set("orderDateFrom", query.orderDateFrom);
	if (query.orderDateTo) searchParams.set("orderDateTo", query.orderDateTo);
	if (query.status) {
		for (const s of query.status) {
			searchParams.append("status", s);
		}
	}
	return http.get<Paginated<ReportOrderLineDto>>(
		`${basePath(workspaceId)}/${reportId}/orders`,
		{ params: searchParams },
	);
}

export function getReportOrdersSummary(
	workspaceId: string,
	reportId: string,
): Promise<ReportOrdersSummaryDto> {
	return http.get<ReportOrdersSummaryDto>(
		`${basePath(workspaceId)}/${reportId}/orders/summary`,
	);
}

export function deleteReportOrderLine(
	workspaceId: string,
	reportId: string,
	lineId: string,
): Promise<void> {
	return http.delete<void>(
		`${basePath(workspaceId)}/${reportId}/orders/${lineId}`,
	);
}

export function listReportCosts(
	workspaceId: string,
	reportId: string,
	query: ReportCostsQuery,
): Promise<Paginated<ReportVariantCostDto>> {
	return http.get<Paginated<ReportVariantCostDto>>(
		`${basePath(workspaceId)}/${reportId}/costs`,
		{
			params: {
				page: query.page,
				pageSize: query.pageSize,
				sortBy: query.sortBy,
				sortDir: query.sortDir,
				...(query.search ? { search: query.search } : {}),
				...(query.missingOnly ? { missingOnly: "true" } : {}),
			},
		},
	);
}

export function getReportCostsSummary(
	workspaceId: string,
	reportId: string,
): Promise<ReportCostsSummaryDto> {
	return http.get<ReportCostsSummaryDto>(
		`${basePath(workspaceId)}/${reportId}/costs/summary`,
	);
}

export function patchReportCost(
	workspaceId: string,
	reportId: string,
	variantId: string,
	input: PatchReportVariantCostInput,
): Promise<ReportVariantCostDto> {
	return http.patch<ReportVariantCostDto, PatchReportVariantCostInput>(
		`${basePath(workspaceId)}/${reportId}/costs/${variantId}`,
		input,
	);
}

export function listReportFixedExpenses(
	workspaceId: string,
	reportId: string,
): Promise<ReportFixedExpenseDto[]> {
	return http.get<ReportFixedExpenseDto[]>(
		`${basePath(workspaceId)}/${reportId}/fixed-expenses`,
	);
}

export function createReportFixedExpense(
	workspaceId: string,
	reportId: string,
	input: CreateReportFixedExpenseInput,
): Promise<ReportFixedExpenseDto> {
	return http.post<ReportFixedExpenseDto, CreateReportFixedExpenseInput>(
		`${basePath(workspaceId)}/${reportId}/fixed-expenses`,
		input,
	);
}

export function updateReportFixedExpense(
	workspaceId: string,
	reportId: string,
	expenseId: string,
	input: UpdateReportFixedExpenseInput,
): Promise<ReportFixedExpenseDto> {
	return http.patch<ReportFixedExpenseDto, UpdateReportFixedExpenseInput>(
		`${basePath(workspaceId)}/${reportId}/fixed-expenses/${expenseId}`,
		input,
	);
}

export function deleteReportFixedExpense(
	workspaceId: string,
	reportId: string,
	expenseId: string,
): Promise<void> {
	return http.delete<void>(
		`${basePath(workspaceId)}/${reportId}/fixed-expenses/${expenseId}`,
	);
}

export function patchReportSummaryInputs(
	workspaceId: string,
	reportId: string,
	input: PatchReportSummaryInputsInput,
): Promise<ReportSummaryDto> {
	return http.patch<ReportSummaryDto, PatchReportSummaryInputsInput>(
		`${basePath(workspaceId)}/${reportId}/summary-inputs`,
		input,
	);
}

export function getReportSummary(
	workspaceId: string,
	reportId: string,
): Promise<ReportSummaryDto> {
	return http.get<ReportSummaryDto>(
		`${basePath(workspaceId)}/${reportId}/summary`,
	);
}

export function requestReportExportTicket(
	workspaceId: string,
	reportId: string,
	format: "csv" | "pdf",
): Promise<{ url: string }> {
	return http.post<{ url: string }, Record<string, never>>(
		`${basePath(workspaceId)}/${reportId}/export/${format}/ticket`,
		{},
	);
}

export function completeReport(
	workspaceId: string,
	reportId: string,
): Promise<ReportDto> {
	return http.post<ReportDto>(`${basePath(workspaceId)}/${reportId}/complete`);
}

export function deleteReport(
	workspaceId: string,
	reportId: string,
): Promise<void> {
	return http.delete<void>(`${basePath(workspaceId)}/${reportId}`);
}

export function createReportImport(
	workspaceId: string,
	reportId: string,
	input: CreateReportImportInput,
): Promise<ReportImportDto> {
	return http.post<ReportImportDto, CreateReportImportInput>(
		`${basePath(workspaceId)}/${reportId}/imports`,
		input,
	);
}

export function getReportImport(
	workspaceId: string,
	reportId: string,
	importId: string,
): Promise<ReportImportDto> {
	return http.get<ReportImportDto>(
		`${basePath(workspaceId)}/${reportId}/imports/${importId}`,
	);
}

export function cancelReportImport(
	workspaceId: string,
	reportId: string,
	importId: string,
): Promise<ReportImportDto> {
	return http.post<ReportImportDto>(
		`${basePath(workspaceId)}/${reportId}/imports/${importId}/cancel`,
	);
}

export function finalizeReportImport(
	workspaceId: string,
	reportId: string,
	importId: string,
): Promise<ReportImportDto> {
	return http.post<ReportImportDto>(
		`${basePath(workspaceId)}/${reportId}/imports/${importId}/finalize`,
	);
}

export function listMissingSkus(
	workspaceId: string,
	reportId: string,
	importId: string,
	params?: { cursor?: string; limit?: number },
): Promise<MissingSkuListResponseDto> {
	return http.get<MissingSkuListResponseDto>(
		`${basePath(workspaceId)}/${reportId}/imports/${importId}/missing-skus`,
		{
			params: {
				...(params?.cursor ? { cursor: params.cursor } : {}),
				...(params?.limit ? { limit: params.limit } : {}),
			},
		},
	);
}

export function updateMissingSkus(
	workspaceId: string,
	reportId: string,
	importId: string,
	input: MissingSkuUpdateInput,
): Promise<MissingSkuUpdateResponseDto> {
	return http.put<MissingSkuUpdateResponseDto, MissingSkuUpdateInput>(
		`${basePath(workspaceId)}/${reportId}/imports/${importId}/missing-skus`,
		input,
	);
}

export function skipMissingSkus(
	workspaceId: string,
	reportId: string,
	importId: string,
): Promise<ReportImportDto> {
	return http.post<ReportImportDto>(
		`${basePath(workspaceId)}/${reportId}/imports/${importId}/missing-skus/skip`,
	);
}

export interface UploadImportFileOptions {
	onProgress?: (
		percent: number,
		loadedBytes: number,
		totalBytes: number,
	) => void;
	signal?: AbortSignal;
}

export function uploadImportFile(
	workspaceId: string,
	reportId: string,
	importId: string,
	file: File,
	options?: UploadImportFileOptions,
): Promise<ReportImportDto> {
	return new Promise((resolve, reject) => {
		if (options?.signal?.aborted) {
			reject(new DOMException("Upload aborted", "AbortError"));
			return;
		}

		const xhr = new XMLHttpRequest();
		const url = `${env.NEXT_PUBLIC_API_URL}${basePath(workspaceId)}/${reportId}/imports/${importId}/file`;

		const cleanup = () => {
			options?.signal?.removeEventListener("abort", handleAbort);
		};

		const handleAbort = () => {
			xhr.abort();
		};

		options?.signal?.addEventListener("abort", handleAbort, { once: true });

		xhr.open("PUT", url, true);
		xhr.withCredentials = true;
		xhr.setRequestHeader("Content-Type", "text/csv");
		xhr.setRequestHeader("X-Upload-Total-Bytes", String(file.size));

		xhr.upload.onprogress = (event) => {
			const total = event.lengthComputable ? event.total : file.size;
			if (total > 0) {
				const percent = Math.min(100, Math.round((event.loaded / total) * 100));
				options?.onProgress?.(percent, event.loaded, total);
			}
		};

		xhr.onload = () => {
			cleanup();
			let parsed: unknown = null;
			try {
				parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
			} catch {
				parsed = null;
			}

			if (xhr.status >= 200 && xhr.status < 300) {
				if (
					typeof parsed === "object" &&
					parsed !== null &&
					"success" in parsed &&
					(parsed as { success: unknown }).success === true &&
					"data" in parsed
				) {
					resolve((parsed as ApiSuccessResponse<ReportImportDto>).data);
					return;
				}
				resolve(parsed as ReportImportDto);
				return;
			}

			if (
				typeof parsed === "object" &&
				parsed !== null &&
				"success" in parsed &&
				(parsed as { success: unknown }).success === false &&
				"error" in parsed
			) {
				const errPayload = parsed as ApiErrorResponse;
				reject(
					new ApiError(
						xhr.status,
						errPayload.error.message,
						errPayload.error.code,
						errPayload.error.issues,
						errPayload.error.details,
					),
				);
				return;
			}

			reject(new ApiError(xhr.status || 500, "Upload failed"));
		};

		xhr.onerror = () => {
			cleanup();
			reject(new ApiError(0, "Network error while uploading CSV"));
		};

		xhr.onabort = () => {
			cleanup();
			reject(new DOMException("Upload aborted", "AbortError"));
		};

		xhr.send(file);
	});
}

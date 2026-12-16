"use client";

import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type {
	CreateReportImportInput,
	CreateReportInput,
	MissingSkuUpdateInput,
	ReportListQuery,
	ReportOrdersQuery,
} from "@workspace/shared";
import { useEffect, useRef } from "react";
import { ApiError } from "@/lib/axios";
import {
	cancelReportImport,
	createReport,
	createReportImport,
	deleteReportOrderLine,
	finalizeReportImport,
	getReport,
	getReportImport,
	getReportOrdersSummary,
	listMissingSkus,
	listReportOrders,
	listReports,
	skipMissingSkus,
	updateMissingSkus,
} from "./api";

export const reportKeys = {
	all: (workspaceId: string) => ["reports", workspaceId] as const,
	lists: (workspaceId: string) =>
		[...reportKeys.all(workspaceId), "list"] as const,
	list: (workspaceId: string, query: ReportListQuery) =>
		[...reportKeys.lists(workspaceId), query] as const,
	detail: (workspaceId: string, reportId: string) =>
		[...reportKeys.all(workspaceId), "detail", reportId] as const,
	orders: (workspaceId: string, reportId: string) =>
		[...reportKeys.all(workspaceId), "orders", reportId] as const,
	ordersList: (
		workspaceId: string,
		reportId: string,
		query: ReportOrdersQuery,
	) => [...reportKeys.orders(workspaceId, reportId), "list", query] as const,
	ordersSummary: (workspaceId: string, reportId: string) =>
		[...reportKeys.orders(workspaceId, reportId), "summary"] as const,
	importDetail: (workspaceId: string, reportId: string, importId: string) =>
		[...reportKeys.all(workspaceId), "import", reportId, importId] as const,
	missingSkus: (workspaceId: string, reportId: string, importId: string) =>
		[
			...reportKeys.importDetail(workspaceId, reportId, importId),
			"missing-skus",
		] as const,
};

export function useReportsQuery(
	workspaceId: string | null,
	query: ReportListQuery,
) {
	return useQuery({
		queryKey: reportKeys.list(workspaceId ?? "", query),
		queryFn: () => listReports(workspaceId ?? "", query),
		enabled: Boolean(workspaceId),
		placeholderData: keepPreviousData,
	});
}

export function useReportQuery(
	workspaceId: string | null,
	reportId: string,
	options?: { enabled?: boolean },
) {
	return useQuery({
		queryKey: reportKeys.detail(workspaceId ?? "", reportId),
		queryFn: () => getReport(workspaceId ?? "", reportId),
		enabled: Boolean(workspaceId && reportId) && (options?.enabled ?? true),
	});
}

export function useReportOrdersQuery(
	workspaceId: string | null,
	reportId: string,
	query: ReportOrdersQuery,
	options?: { enabled?: boolean },
) {
	return useQuery({
		queryKey: reportKeys.ordersList(workspaceId ?? "", reportId, query),
		queryFn: () => listReportOrders(workspaceId ?? "", reportId, query),
		enabled: Boolean(workspaceId && reportId) && (options?.enabled ?? true),
		placeholderData: keepPreviousData,
	});
}

export function useReportOrdersSummaryQuery(
	workspaceId: string | null,
	reportId: string,
	options?: { enabled?: boolean },
) {
	return useQuery({
		queryKey: reportKeys.ordersSummary(workspaceId ?? "", reportId),
		queryFn: () => getReportOrdersSummary(workspaceId ?? "", reportId),
		enabled: Boolean(workspaceId && reportId) && (options?.enabled ?? true),
	});
}

export function useDeleteReportOrderLineMutation(
	workspaceId: string,
	reportId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (lineId: string) =>
			deleteReportOrderLine(workspaceId, reportId, lineId),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: reportKeys.orders(workspaceId, reportId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.detail(workspaceId, reportId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.lists(workspaceId),
			});
		},
	});
}

function isTransientPollingError(error: unknown): boolean {
	if (error instanceof ApiError) {
		return error.status === 0 || error.status === 429 || error.status >= 500;
	}
	return true;
}

export function useReportImportQuery(
	workspaceId: string | null,
	reportId: string,
	importId: string,
) {
	const queryClient = useQueryClient();
	const invalidatedCompleteRef = useRef(false);

	const query = useQuery({
		queryKey: reportKeys.importDetail(workspaceId ?? "", reportId, importId),
		queryFn: () => getReportImport(workspaceId ?? "", reportId, importId),
		enabled: Boolean(workspaceId && reportId && importId),
		refetchInterval: (q) => {
			const status = q.state.data?.status;
			if (status === "UPLOADING" || status === "FINALIZING") {
				return 1000;
			}
			return false;
		},
		refetchIntervalInBackground: false,
		retry: (_failureCount, error) => isTransientPollingError(error),
		retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 15_000),
	});

	useEffect(() => {
		if (
			workspaceId &&
			query.data?.status === "COMPLETED" &&
			!invalidatedCompleteRef.current
		) {
			invalidatedCompleteRef.current = true;
			void queryClient.invalidateQueries({
				queryKey: reportKeys.lists(workspaceId),
			});
		}
	}, [workspaceId, query.data?.status, queryClient]);

	const isReconnecting =
		query.failureCount > 0 &&
		(query.isFetching || isTransientPollingError(query.error));

	return {
		...query,
		isReconnecting,
	};
}

export function useCreateReportMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateReportInput) => createReport(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: reportKeys.lists(workspaceId),
			});
		},
	});
}

export function useCreateReportImportMutation(
	workspaceId: string,
	reportId?: string,
) {
	return useMutation({
		mutationFn: (params: {
			reportId?: string;
			input: CreateReportImportInput;
		}) => {
			const targetReportId = params.reportId ?? reportId ?? "";
			return createReportImport(workspaceId, targetReportId, params.input);
		},
	});
}

export function useCancelReportImportMutation(
	workspaceId: string,
	reportId: string,
	importId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => cancelReportImport(workspaceId, reportId, importId),
		onSuccess: (updated) => {
			queryClient.setQueryData(
				reportKeys.importDetail(workspaceId, reportId, importId),
				updated,
			);
		},
	});
}

export function useFinalizeReportImportMutation(
	workspaceId: string,
	reportId: string,
	importId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => finalizeReportImport(workspaceId, reportId, importId),
		onSuccess: (updated) => {
			queryClient.setQueryData(
				reportKeys.importDetail(workspaceId, reportId, importId),
				updated,
			);
		},
	});
}

export function useUpdateMissingSkusMutation(
	workspaceId: string,
	reportId: string,
	importId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: MissingSkuUpdateInput) =>
			updateMissingSkus(workspaceId, reportId, importId, input),
		onSuccess: (res) => {
			if (res.status === "READY") {
				void queryClient.invalidateQueries({
					queryKey: reportKeys.importDetail(workspaceId, reportId, importId),
				});
			}
		},
	});
}

export function useSkipMissingSkusMutation(
	workspaceId: string,
	reportId: string,
	importId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => skipMissingSkus(workspaceId, reportId, importId),
		onSuccess: (updated) => {
			queryClient.setQueryData(
				reportKeys.importDetail(workspaceId, reportId, importId),
				updated,
			);
		},
	});
}

export function useMissingSkusFetcher(
	workspaceId: string,
	reportId: string,
	importId: string,
) {
	return (cursor?: string, limit = 200) =>
		listMissingSkus(workspaceId, reportId, importId, { cursor, limit });
}

"use client";

import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type {
	CreateReportFixedExpenseInput,
	CreateReportImportInput,
	CreateReportInput,
	MissingSkuUpdateInput,
	Paginated,
	PatchReportSummaryInputsInput,
	PatchReportVariantCostInput,
	ReportCostsQuery,
	ReportListQuery,
	ReportOrdersQuery,
	ReportVariantCostDto,
	UpdateReportFixedExpenseInput,
} from "@workspace/shared";
import { useEffect, useRef } from "react";
import { ApiError } from "@/lib/axios";
import {
	cancelReportImport,
	completeReport,
	createReport,
	createReportFixedExpense,
	createReportImport,
	deleteReport,
	deleteReportFixedExpense,
	deleteReportOrderLine,
	finalizeReportImport,
	getReport,
	getReportCostsSummary,
	getReportImport,
	getReportOrdersSummary,
	getReportSummary,
	listMissingSkus,
	listReportCosts,
	listReportFixedExpenses,
	listReportOrders,
	listReports,
	patchReportCost,
	patchReportSummaryInputs,
	skipMissingSkus,
	updateMissingSkus,
	updateReportFixedExpense,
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
	costs: (workspaceId: string, reportId: string) =>
		[...reportKeys.all(workspaceId), "costs", reportId] as const,
	costsLists: (workspaceId: string, reportId: string) =>
		[...reportKeys.costs(workspaceId, reportId), "list"] as const,
	costsList: (workspaceId: string, reportId: string, query: ReportCostsQuery) =>
		[...reportKeys.costsLists(workspaceId, reportId), query] as const,
	costsSummary: (workspaceId: string, reportId: string) =>
		[...reportKeys.costs(workspaceId, reportId), "summary"] as const,
	summary: (workspaceId: string, reportId: string) =>
		[...reportKeys.all(workspaceId), "summary", reportId] as const,
	fixedExpenses: (workspaceId: string, reportId: string) =>
		[...reportKeys.all(workspaceId), "fixed-expenses", reportId] as const,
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

function invalidateReportWrites(
	queryClient: ReturnType<typeof useQueryClient>,
	workspaceId: string,
	reportId: string,
) {
	void queryClient.invalidateQueries({
		queryKey: reportKeys.summary(workspaceId, reportId),
	});
	void queryClient.invalidateQueries({
		queryKey: reportKeys.fixedExpenses(workspaceId, reportId),
	});
	void queryClient.invalidateQueries({
		queryKey: reportKeys.orders(workspaceId, reportId),
	});
	void queryClient.invalidateQueries({
		queryKey: reportKeys.costsSummary(workspaceId, reportId),
	});
	void queryClient.invalidateQueries({
		queryKey: reportKeys.detail(workspaceId, reportId),
	});
	void queryClient.invalidateQueries({
		queryKey: reportKeys.lists(workspaceId),
	});
}

export function useDeleteReportOrderLineMutation(
	workspaceId: string,
	reportId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: reportKeys.detail(workspaceId, reportId),
		mutationFn: (lineId: string) =>
			deleteReportOrderLine(workspaceId, reportId, lineId),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: reportKeys.costs(workspaceId, reportId),
			});
			invalidateReportWrites(queryClient, workspaceId, reportId);
		},
	});
}

export function useReportCostsQuery(
	workspaceId: string | null,
	reportId: string,
	query: ReportCostsQuery,
	options?: { enabled?: boolean },
) {
	return useQuery({
		queryKey: reportKeys.costsList(workspaceId ?? "", reportId, query),
		queryFn: () => listReportCosts(workspaceId ?? "", reportId, query),
		enabled: Boolean(workspaceId && reportId) && (options?.enabled ?? true),
		placeholderData: keepPreviousData,
	});
}

export function useReportCostsSummaryQuery(
	workspaceId: string | null,
	reportId: string,
	options?: { enabled?: boolean },
) {
	return useQuery({
		queryKey: reportKeys.costsSummary(workspaceId ?? "", reportId),
		queryFn: () => getReportCostsSummary(workspaceId ?? "", reportId),
		enabled: Boolean(workspaceId && reportId) && (options?.enabled ?? true),
	});
}

export function usePatchReportCostMutation(
	workspaceId: string,
	reportId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: reportKeys.detail(workspaceId, reportId),
		mutationFn: ({
			variantId,
			input,
		}: {
			variantId: string;
			input: PatchReportVariantCostInput;
		}) => patchReportCost(workspaceId, reportId, variantId, input),
		onSuccess: (updated) => {
			queryClient.setQueriesData<Paginated<ReportVariantCostDto>>(
				{ queryKey: reportKeys.costsLists(workspaceId, reportId) },
				(prev) => {
					if (!prev) return prev;
					const hasMatch = prev.items.some(
						(item) => item.variantId === updated.variantId,
					);
					if (!hasMatch) return prev;
					return {
						...prev,
						items: prev.items.map((item) =>
							item.variantId === updated.variantId ? updated : item,
						),
					};
				},
			);
			void queryClient.invalidateQueries({
				queryKey: reportKeys.costsSummary(workspaceId, reportId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.summary(workspaceId, reportId),
			});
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

export function useReportSummaryQuery(
	workspaceId: string | null,
	reportId: string,
	options?: { enabled?: boolean },
) {
	return useQuery({
		queryKey: reportKeys.summary(workspaceId ?? "", reportId),
		queryFn: () => getReportSummary(workspaceId ?? "", reportId),
		enabled: Boolean(workspaceId && reportId) && (options?.enabled ?? true),
	});
}

export function useReportFixedExpensesQuery(
	workspaceId: string | null,
	reportId: string,
	options?: { enabled?: boolean },
) {
	return useQuery({
		queryKey: reportKeys.fixedExpenses(workspaceId ?? "", reportId),
		queryFn: () => listReportFixedExpenses(workspaceId ?? "", reportId),
		enabled: Boolean(workspaceId && reportId) && (options?.enabled ?? true),
	});
}

function invalidateReportSummaryQueries(
	queryClient: ReturnType<typeof useQueryClient>,
	workspaceId: string,
	reportId: string,
) {
	void queryClient.invalidateQueries({
		queryKey: reportKeys.summary(workspaceId, reportId),
	});
	void queryClient.invalidateQueries({
		queryKey: reportKeys.fixedExpenses(workspaceId, reportId),
	});
}

export function useCreateReportFixedExpenseMutation(
	workspaceId: string,
	reportId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: reportKeys.detail(workspaceId, reportId),
		mutationFn: (input: CreateReportFixedExpenseInput) =>
			createReportFixedExpense(workspaceId, reportId, input),
		onSuccess: () => {
			invalidateReportSummaryQueries(queryClient, workspaceId, reportId);
		},
	});
}

export function useUpdateReportFixedExpenseMutation(
	workspaceId: string,
	reportId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: reportKeys.detail(workspaceId, reportId),
		mutationFn: ({
			expenseId,
			input,
		}: {
			expenseId: string;
			input: UpdateReportFixedExpenseInput;
		}) => updateReportFixedExpense(workspaceId, reportId, expenseId, input),
		onSuccess: () => {
			invalidateReportSummaryQueries(queryClient, workspaceId, reportId);
		},
	});
}

export function useDeleteReportFixedExpenseMutation(
	workspaceId: string,
	reportId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: reportKeys.detail(workspaceId, reportId),
		mutationFn: (expenseId: string) =>
			deleteReportFixedExpense(workspaceId, reportId, expenseId),
		onSuccess: () => {
			invalidateReportSummaryQueries(queryClient, workspaceId, reportId);
		},
	});
}

export function usePatchReportSummaryInputsMutation(
	workspaceId: string,
	reportId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: reportKeys.detail(workspaceId, reportId),
		mutationFn: (input: PatchReportSummaryInputsInput) =>
			patchReportSummaryInputs(workspaceId, reportId, input),
		onSuccess: (updated) => {
			queryClient.setQueryData(
				reportKeys.summary(workspaceId, reportId),
				updated,
			);
		},
	});
}

export function useCompleteReportMutation(
	workspaceId: string,
	reportId: string,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: reportKeys.detail(workspaceId, reportId),
		mutationFn: () => completeReport(workspaceId, reportId),
		onSuccess: (updated) => {
			queryClient.setQueryData(
				reportKeys.detail(workspaceId, reportId),
				updated,
			);
			invalidateReportWrites(queryClient, workspaceId, reportId);
		},
	});
}

export function useDeleteReportMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (reportId: string) => deleteReport(workspaceId, reportId),
		onSuccess: (_data, reportId) => {
			void queryClient.invalidateQueries({
				queryKey: reportKeys.lists(workspaceId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.detail(workspaceId, reportId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.summary(workspaceId, reportId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.orders(workspaceId, reportId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.costs(workspaceId, reportId),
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
				queryKey: reportKeys.detail(workspaceId, reportId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.orders(workspaceId, reportId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.costs(workspaceId, reportId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.summary(workspaceId, reportId),
			});
			void queryClient.invalidateQueries({
				queryKey: reportKeys.lists(workspaceId),
			});
		}
	}, [workspaceId, reportId, query.data?.status, queryClient]);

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

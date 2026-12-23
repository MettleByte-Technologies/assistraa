"use client";

import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import {
	type CreateReportFixedExpenseInput,
	type CreateReportImportInput,
	type CreateReportInput,
	calculateReportTotals,
	type MissingSkuUpdateInput,
	type Paginated,
	type PatchReportSummaryInputsInput,
	type PatchReportVariantCostInput,
	type ReportCostEditableField,
	type ReportCostsQuery,
	type ReportCostsSummaryDto,
	type ReportFixedExpenseDto,
	type ReportListQuery,
	type ReportOrdersQuery,
	type ReportSummaryDto,
	type ReportVariantCostDto,
	type UpdateReportFixedExpenseInput,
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

function updateCostsSummaryDelta(
	prevSummary: ReportCostsSummaryDto,
	prevRow: ReportVariantCostDto,
	nextRow: ReportVariantCostDto,
): ReportCostsSummaryDto {
	const costDelta =
		BigInt(prevRow.units) *
		BigInt(nextRow.unitTotalCostCents - prevRow.unitTotalCostCents);
	const missingDelta =
		(nextRow.cogsMissing ? 1 : 0) - (prevRow.cogsMissing ? 1 : 0);
	return {
		...prevSummary,
		missingCogsVariants: Math.max(
			0,
			prevSummary.missingCogsVariants + missingDelta,
		),
		totalCostCents: Number(BigInt(prevSummary.totalCostCents) + costDelta),
	};
}

const EDITABLE_COST_FIELDS: readonly ReportCostEditableField[] = [
	"cogs",
	"prepAndLabel",
	"channelInbound",
	"shippingCost",
	"inboundWarehouse",
	"otherCosts",
];

function applyOptimisticCostPatchToDto(
	prev: ReportVariantCostDto,
	input: PatchReportVariantCostInput,
): ReportVariantCostDto {
	let unitDelta = 0;
	const next = { ...prev };
	for (const field of EDITABLE_COST_FIELDS) {
		const incoming = input[field];
		if (incoming !== undefined) {
			unitDelta += incoming - prev[field];
			next[field] = incoming;
		}
	}
	next.unitTotalCostCents = prev.unitTotalCostCents + unitDelta;
	next.cogsMissing = next.cogs === 0;
	return next;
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
		onMutate: async ({ variantId, input }) => {
			let prevRow: ReportVariantCostDto | undefined;
			const lists = queryClient.getQueriesData<Paginated<ReportVariantCostDto>>(
				{ queryKey: reportKeys.costsLists(workspaceId, reportId) },
			);
			for (const [, page] of lists) {
				const found = page?.items.find((item) => item.variantId === variantId);
				if (found) {
					prevRow = found;
					break;
				}
			}
			if (!prevRow) {
				return { prevRow: undefined, appliedOptimistic: undefined };
			}

			const optimisticRow = applyOptimisticCostPatchToDto(prevRow, input);
			queryClient.setQueriesData<Paginated<ReportVariantCostDto>>(
				{ queryKey: reportKeys.costsLists(workspaceId, reportId) },
				(prev) => {
					if (!prev) return prev;
					if (!prev.items.some((item) => item.variantId === variantId)) {
						return prev;
					}
					return {
						...prev,
						items: prev.items.map((item) =>
							item.variantId === variantId ? optimisticRow : item,
						),
					};
				},
			);
			queryClient.setQueryData<ReportCostsSummaryDto>(
				reportKeys.costsSummary(workspaceId, reportId),
				(prevSummary) =>
					prevSummary
						? updateCostsSummaryDelta(prevSummary, prevRow, optimisticRow)
						: prevSummary,
			);
			return { prevRow, appliedOptimistic: optimisticRow };
		},
		onError: (_err, { variantId }, context) => {
			if (!context?.prevRow || !context.appliedOptimistic) return;
			const { prevRow, appliedOptimistic } = context;
			queryClient.setQueriesData<Paginated<ReportVariantCostDto>>(
				{ queryKey: reportKeys.costsLists(workspaceId, reportId) },
				(prev) => {
					if (!prev) return prev;
					if (!prev.items.some((item) => item.variantId === variantId)) {
						return prev;
					}
					return {
						...prev,
						items: prev.items.map((item) =>
							item.variantId === variantId ? prevRow : item,
						),
					};
				},
			);
			queryClient.setQueryData<ReportCostsSummaryDto>(
				reportKeys.costsSummary(workspaceId, reportId),
				(prevSummary) =>
					prevSummary
						? updateCostsSummaryDelta(prevSummary, appliedOptimistic, prevRow)
						: prevSummary,
			);
		},
		onSuccess: (updated, _vars, context) => {
			const baseline = context?.appliedOptimistic;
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
			if (baseline) {
				queryClient.setQueryData<ReportCostsSummaryDto>(
					reportKeys.costsSummary(workspaceId, reportId),
					(prevSummary) =>
						prevSummary
							? updateCostsSummaryDelta(prevSummary, baseline, updated)
							: prevSummary,
				);
			}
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

function applyFixedExpenseCacheUpdate(
	queryClient: ReturnType<typeof useQueryClient>,
	workspaceId: string,
	reportId: string,
	transform: (expenses: ReportFixedExpenseDto[]) => ReportFixedExpenseDto[],
) {
	queryClient.setQueryData<ReportFixedExpenseDto[]>(
		reportKeys.fixedExpenses(workspaceId, reportId),
		(prev) => (prev ? transform(prev) : prev),
	);

	let hadSummaryCache = false;
	queryClient.setQueryData<ReportSummaryDto>(
		reportKeys.summary(workspaceId, reportId),
		(prev) => {
			if (!prev) return prev;
			hadSummaryCache = true;
			const nextExpenses = transform(prev.fixedExpenses);
			let fixedBig = 0n;
			for (const exp of nextExpenses) {
				fixedBig += BigInt(exp.amountCents);
			}
			const fixedExpensesSum = Number(fixedBig);
			const computed = calculateReportTotals({
				totalSales: prev.totals.totalSales,
				totalCost: prev.totals.totalCost,
				canadaProfits: prev.canadaProfitsCents,
				reimbursementsInput: prev.reimbursementsInputCents,
				fixedExpenses: fixedExpensesSum,
			});
			return {
				...prev,
				fixedExpenses: nextExpenses,
				totals: {
					...prev.totals,
					fixedExpenses: fixedExpensesSum,
					reimbursements: computed.reimbursements,
					totalIncome: computed.totalIncome,
					operatingExpense: computed.operatingExpense,
					netProfit: computed.netProfit,
					netProfitPercent: computed.netProfitPercent,
				},
			};
		},
	);

	if (!hadSummaryCache) {
		void queryClient.invalidateQueries({
			queryKey: reportKeys.summary(workspaceId, reportId),
		});
	}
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
		onSuccess: (created) => {
			applyFixedExpenseCacheUpdate(
				queryClient,
				workspaceId,
				reportId,
				(expenses) =>
					expenses.some((e) => e.id === created.id)
						? expenses
						: [...expenses, created],
			);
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
		onSuccess: (updated) => {
			applyFixedExpenseCacheUpdate(
				queryClient,
				workspaceId,
				reportId,
				(expenses) => expenses.map((e) => (e.id === updated.id ? updated : e)),
			);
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
		onSuccess: (_data, expenseId) => {
			applyFixedExpenseCacheUpdate(
				queryClient,
				workspaceId,
				reportId,
				(expenses) => expenses.filter((e) => e.id !== expenseId),
			);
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
	const consecutivePollErrorsRef = useRef(0);

	const query = useQuery({
		queryKey: reportKeys.importDetail(workspaceId ?? "", reportId, importId),
		queryFn: async () => {
			try {
				const dto = await getReportImport(
					workspaceId ?? "",
					reportId,
					importId,
				);
				consecutivePollErrorsRef.current = 0;
				return dto;
			} catch (err) {
				consecutivePollErrorsRef.current += 1;
				throw err;
			}
		},
		enabled: Boolean(workspaceId && reportId && importId),
		refetchInterval: (q) => {
			const status = q.state.data?.status;
			if (status === "UPLOADING" || status === "FINALIZING") {
				const errCount = consecutivePollErrorsRef.current;
				if (errCount > 0) {
					return Math.min(1500 * 2 ** Math.min(errCount, 4), 15_000);
				}
				return 1500;
			}
			return false;
		},
		refetchIntervalInBackground: false,
		retry: (failureCount, error) =>
			isTransientPollingError(error) && failureCount < 2,
		retryDelay: (attempt) => Math.min(1500 * 2 ** attempt, 15_000),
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

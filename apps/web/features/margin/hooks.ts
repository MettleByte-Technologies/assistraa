"use client";

import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import {
	applyMarginCosts,
	type BulkDeleteMarginInput,
	type BulkUpdateMarginInput,
	type MarginFilterQuery,
	type MarginListQuery,
	type MarginRowDto,
	type Paginated,
	type UpdateMarginCostsInput,
} from "@workspace/shared";
import {
	bulkDeleteMargin,
	bulkUpdateMargin,
	copyMarginVariant,
	downloadMarginCsv,
	listMarginRows,
	updateMarginCosts,
} from "./api";

export const marginKeys = {
	all: (workspaceId: string) => ["margin", workspaceId] as const,
	lists: (workspaceId: string) =>
		[...marginKeys.all(workspaceId), "list"] as const,
	list: (workspaceId: string, query: MarginListQuery) =>
		[...marginKeys.lists(workspaceId), query] as const,
};

export function useMarginRowsQuery(
	workspaceId: string | null,
	query: MarginListQuery,
) {
	return useQuery({
		queryKey: marginKeys.list(workspaceId ?? "", query),
		queryFn: () => listMarginRows(workspaceId ?? "", query),
		enabled: Boolean(workspaceId),
		placeholderData: keepPreviousData,
	});
}

export function useUpdateMarginCostsMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			variantId,
			input,
		}: {
			variantId: string;
			input: UpdateMarginCostsInput;
		}) => updateMarginCosts(workspaceId, variantId, input),
		onSuccess: (row, variables) => {
			queryClient.setQueriesData<Paginated<MarginRowDto>>(
				{ queryKey: marginKeys.lists(workspaceId) },
				(old) =>
					old
						? {
								...old,
								items: old.items.map((item) =>
									item.variantId === row.variantId
										? applyMarginCosts(item, variables.input)
										: item,
								),
							}
						: old,
			);
		},
	});
}

export function useBulkUpdateMarginMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: BulkUpdateMarginInput) =>
			bulkUpdateMargin(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: marginKeys.all(workspaceId),
			});
		},
	});
}

export function useBulkDeleteMarginMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: BulkDeleteMarginInput) =>
			bulkDeleteMargin(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: marginKeys.all(workspaceId),
			});
		},
	});
}

export function useCopyMarginVariantMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (variantId: string) =>
			copyMarginVariant(workspaceId, variantId),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: marginKeys.all(workspaceId),
			});
		},
	});
}

export function useExportMarginCsvMutation(workspaceId: string) {
	return useMutation({
		mutationFn: (query: MarginFilterQuery) =>
			downloadMarginCsv(workspaceId, query),
	});
}

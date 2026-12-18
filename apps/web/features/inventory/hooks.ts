"use client";

import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import {
	applyInventoryStock,
	type BulkDeleteInventoryInput,
	type BulkUpdateInventoryInput,
	type InventoryFilterQuery,
	type InventoryListQuery,
	type InventoryListResponse,
	type UpdateInventoryInput,
} from "@workspace/shared";
import {
	bulkDeleteInventory,
	bulkUpdateInventory,
	downloadInventoryCsv,
	listInventoryRows,
	updateInventoryStock,
} from "./api";

export const inventoryKeys = {
	all: (workspaceId: string) => ["inventory", workspaceId] as const,
	lists: (workspaceId: string) =>
		[...inventoryKeys.all(workspaceId), "list"] as const,
	list: (workspaceId: string, query: InventoryListQuery) =>
		[...inventoryKeys.lists(workspaceId), query] as const,
};

export function useInventoryRowsQuery(
	workspaceId: string | null,
	query: InventoryListQuery,
) {
	return useQuery({
		queryKey: inventoryKeys.list(workspaceId ?? "", query),
		queryFn: () => listInventoryRows(workspaceId ?? "", query),
		enabled: Boolean(workspaceId),
		placeholderData: keepPreviousData,
	});
}

export function useUpdateInventoryStockMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			variantId,
			input,
		}: {
			variantId: string;
			input: UpdateInventoryInput;
		}) => updateInventoryStock(workspaceId, variantId, input),
		onSuccess: (row, variables) => {
			queryClient.setQueriesData<InventoryListResponse>(
				{ queryKey: inventoryKeys.lists(workspaceId) },
				(old) =>
					old
						? {
								...old,
								items: old.items.map((item) =>
									item.variantId === row.variantId
										? applyInventoryStock(item, variables.input)
										: item,
								),
							}
						: old,
			);
		},
	});
}

export function useBulkUpdateInventoryMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: BulkUpdateInventoryInput) =>
			bulkUpdateInventory(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: inventoryKeys.all(workspaceId),
			});
		},
	});
}

export function useBulkDeleteInventoryMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: BulkDeleteInventoryInput) =>
			bulkDeleteInventory(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: inventoryKeys.all(workspaceId),
			});
		},
	});
}

export function useExportInventoryCsvMutation(workspaceId: string) {
	return useMutation({
		mutationFn: (query: InventoryFilterQuery) =>
			downloadInventoryCsv(workspaceId, query),
	});
}

"use client";

import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type {
	CreateWarehouseInput,
	UpdateWarehouseInput,
	WarehouseListQuery,
} from "@workspace/shared";
import {
	createWarehouse,
	deleteWarehouse,
	getWarehouse,
	listWarehouses,
	updateWarehouse,
} from "./api";

export const warehouseKeys = {
	all: (workspaceId: string) => ["warehouses", workspaceId] as const,
	list: (workspaceId: string, query: WarehouseListQuery) =>
		[...warehouseKeys.all(workspaceId), "list", query] as const,
	detail: (workspaceId: string, id: string) =>
		[...warehouseKeys.all(workspaceId), "detail", id] as const,
};

export function useWarehousesQuery(
	workspaceId: string | null,
	query: WarehouseListQuery,
) {
	return useQuery({
		queryKey: warehouseKeys.list(workspaceId ?? "", query),
		queryFn: () => listWarehouses(workspaceId ?? "", query),
		enabled: Boolean(workspaceId),
		placeholderData: keepPreviousData,
	});
}

export function useWarehouseQuery(
	workspaceId: string | null,
	id: string | null,
) {
	return useQuery({
		queryKey: warehouseKeys.detail(workspaceId ?? "", id ?? ""),
		queryFn: () => getWarehouse(workspaceId ?? "", id ?? ""),
		enabled: Boolean(workspaceId && id),
	});
}

export function useCreateWarehouseMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateWarehouseInput) =>
			createWarehouse(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: warehouseKeys.all(workspaceId),
			});
		},
	});
}

export function useUpdateWarehouseMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, input }: { id: string; input: UpdateWarehouseInput }) =>
			updateWarehouse(workspaceId, id, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: warehouseKeys.all(workspaceId),
			});
		},
	});
}

export function useDeleteWarehouseMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => deleteWarehouse(workspaceId, id),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: warehouseKeys.all(workspaceId),
			});
		},
	});
}

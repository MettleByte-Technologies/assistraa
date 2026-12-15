"use client";

import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type {
	BulkDeleteProductsInput,
	CreateProductInput,
	ProductListQuery,
	UpdateProductInput,
} from "@workspace/shared";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
	bulkDeleteProducts,
	copyProduct,
	createProduct,
	deleteProduct,
	getProduct,
	listProductSkus,
	listProducts,
	updateProduct,
} from "./api";

export const productKeys = {
	all: (workspaceId: string) => ["products", workspaceId] as const,
	lists: (workspaceId: string) =>
		[...productKeys.all(workspaceId), "list"] as const,
	list: (workspaceId: string, query: ProductListQuery) =>
		[...productKeys.lists(workspaceId), query] as const,
	detail: (workspaceId: string, id: string) =>
		[...productKeys.all(workspaceId), "detail", id] as const,
	skus: (workspaceId: string, search: string, limit: number) =>
		[...productKeys.all(workspaceId), "skus", { search, limit }] as const,
};

export function useProductsQuery(
	workspaceId: string | null,
	query: ProductListQuery,
) {
	return useQuery({
		queryKey: productKeys.list(workspaceId ?? "", query),
		queryFn: () => listProducts(workspaceId ?? "", query),
		enabled: Boolean(workspaceId),
		placeholderData: keepPreviousData,
	});
}

export function useProductQuery(workspaceId: string | null, id: string | null) {
	return useQuery({
		queryKey: productKeys.detail(workspaceId ?? "", id ?? ""),
		queryFn: () => getProduct(workspaceId ?? "", id ?? ""),
		enabled: Boolean(workspaceId && id),
	});
}

export function useProductSkusSearchQuery(
	workspaceId: string | null,
	search: string,
	options?: { limit?: number; enabled?: boolean },
) {
	const debouncedSearch = useDebouncedValue(search.trim(), 250);
	const limit = options?.limit ?? 20;
	return useQuery({
		queryKey: productKeys.skus(workspaceId ?? "", debouncedSearch, limit),
		queryFn: () =>
			listProductSkus(workspaceId ?? "", {
				search: debouncedSearch || undefined,
				limit,
			}),
		enabled: Boolean(workspaceId) && (options?.enabled ?? true),
	});
}

export function useDeleteProductMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => deleteProduct(workspaceId, id),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: productKeys.all(workspaceId),
			});
		},
	});
}

export function useBulkDeleteProductsMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: BulkDeleteProductsInput) =>
			bulkDeleteProducts(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: productKeys.all(workspaceId),
			});
		},
	});
}

export function useCopyProductMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => copyProduct(workspaceId, id),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: productKeys.all(workspaceId),
			});
		},
	});
}

export function useCreateProductMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateProductInput) =>
			createProduct(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: productKeys.all(workspaceId),
			});
		},
	});
}

export function useUpdateProductMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, input }: { id: string; input: UpdateProductInput }) =>
			updateProduct(workspaceId, id, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: productKeys.all(workspaceId),
			});
		},
	});
}

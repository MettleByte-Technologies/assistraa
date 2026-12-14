"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreateLookupInput } from "@workspace/shared";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
	createBrand,
	createProductCategory,
	createVariantType,
	listBrands,
	listProductCategories,
	listVariantTypes,
} from "./api";

export const catalogKeys = {
	all: (workspaceId: string) => ["catalog", workspaceId] as const,
	brands: (workspaceId: string, search: string, limit: number) =>
		[...catalogKeys.all(workspaceId), "brands", { search, limit }] as const,
	productCategories: (workspaceId: string, search: string, limit: number) =>
		[
			...catalogKeys.all(workspaceId),
			"product-categories",
			{ search, limit },
		] as const,
	variantTypes: (workspaceId: string, search: string, limit: number) =>
		[
			...catalogKeys.all(workspaceId),
			"variant-types",
			{ search, limit },
		] as const,
};

export function useBrandsSearchQuery(
	workspaceId: string | null,
	search: string,
	options?: { limit?: number; enabled?: boolean },
) {
	const debouncedSearch = useDebouncedValue(search.trim(), 250);
	const limit = options?.limit ?? 50;
	return useQuery({
		queryKey: catalogKeys.brands(workspaceId ?? "", debouncedSearch, limit),
		queryFn: () =>
			listBrands(workspaceId ?? "", {
				search: debouncedSearch || undefined,
				limit,
			}),
		enabled: Boolean(workspaceId) && (options?.enabled ?? true),
	});
}

export function useProductCategoriesSearchQuery(
	workspaceId: string | null,
	search: string,
	options?: { limit?: number; enabled?: boolean },
) {
	const debouncedSearch = useDebouncedValue(search.trim(), 250);
	const limit = options?.limit ?? 50;
	return useQuery({
		queryKey: catalogKeys.productCategories(
			workspaceId ?? "",
			debouncedSearch,
			limit,
		),
		queryFn: () =>
			listProductCategories(workspaceId ?? "", {
				search: debouncedSearch || undefined,
				limit,
			}),
		enabled: Boolean(workspaceId) && (options?.enabled ?? true),
	});
}

export function useVariantTypesSearchQuery(
	workspaceId: string | null,
	search: string,
	options?: { limit?: number; enabled?: boolean },
) {
	const debouncedSearch = useDebouncedValue(search.trim(), 250);
	const limit = options?.limit ?? 50;
	return useQuery({
		queryKey: catalogKeys.variantTypes(
			workspaceId ?? "",
			debouncedSearch,
			limit,
		),
		queryFn: () =>
			listVariantTypes(workspaceId ?? "", {
				search: debouncedSearch || undefined,
				limit,
			}),
		enabled: Boolean(workspaceId) && (options?.enabled ?? true),
	});
}

export function useCreateBrandMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateLookupInput) => createBrand(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: catalogKeys.all(workspaceId),
			});
		},
	});
}

export function useCreateProductCategoryMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateLookupInput) =>
			createProductCategory(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: catalogKeys.all(workspaceId),
			});
		},
	});
}

export function useCreateVariantTypeMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateLookupInput) =>
			createVariantType(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: catalogKeys.all(workspaceId),
			});
		},
	});
}

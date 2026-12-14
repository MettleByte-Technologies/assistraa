"use client";

import { AddIcon, RefreshIcon } from "@assistra/icons";
import type { SortingState } from "@tanstack/react-table";
import {
	type ProductListItemDto,
	productListQuerySchema,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@workspace/ui/components/empty";
import { toast } from "@workspace/ui/components/toast";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { NavTabs } from "@/components/nav-tabs";
import { PageHeader } from "@/components/page-header";
import { useCurrentUser } from "@/features/auth/hooks";
import { toProductApiError } from "../errors";
import { useCopyProductMutation, useProductsQuery } from "../hooks";
import { type ProductStatusTabValue, STATUS_TAB_OPTIONS } from "../labels";
import { ProductDeleteDialog } from "./product-delete-dialog";
import {
	ProductFilterPopover,
	type ProductFilterValues,
} from "./product-filter-popover";
import { ProductsEmptyState } from "./products-empty-state";
import { ProductsTable } from "./products-table";

export function ProductsScreen() {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	const parsedQuery = useMemo(() => {
		const raw = {
			page: searchParams.get("page") ?? undefined,
			pageSize: searchParams.get("pageSize") ?? undefined,
			status: searchParams.get("status") ?? undefined,
			brandId: searchParams.get("brandId") ?? undefined,
			sku: searchParams.get("sku") ?? undefined,
			fulfillment: searchParams.get("fulfillment") ?? undefined,
			sortBy: searchParams.get("sortBy") ?? undefined,
			sortDir: searchParams.get("sortDir") ?? undefined,
		};
		const result = productListQuerySchema.safeParse(raw);
		return result.success ? result.data : productListQuerySchema.parse({});
	}, [searchParams]);

	const updateQueryParams = useCallback(
		(mutate: (params: URLSearchParams) => void) => {
			const params = new URLSearchParams(searchParams.toString());
			mutate(params);
			const qs = params.toString();
			const basePath = "/products";
			const target = pathname.startsWith("/products") ? basePath : pathname;
			router.replace(qs ? `${target}?${qs}` : target, { scroll: false });
		},
		[pathname, router, searchParams],
	);

	const { data: user, isLoading: isUserLoading } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const { data, isLoading, isFetching, isError, refetch } = useProductsQuery(
		workspaceId,
		parsedQuery,
	);
	const copyMutation = useCopyProductMutation(workspaceId ?? "");

	const [copyingProductId, setCopyingProductId] = useState<string | null>(null);
	const [deletingProduct, setDeletingProduct] =
		useState<ProductListItemDto | null>(null);

	const sorting: SortingState = useMemo(() => {
		if (parsedQuery.sortBy === "name") {
			return [{ id: "name", desc: parsedQuery.sortDir === "desc" }];
		}
		return [];
	}, [parsedQuery.sortBy, parsedQuery.sortDir]);

	const handleSortingChange = useCallback(
		(nextSorting: SortingState) => {
			const first = nextSorting[0];
			updateQueryParams((params) => {
				params.delete("page");
				if (first?.id === "name") {
					params.set("sortBy", "name");
					params.set("sortDir", first.desc ? "desc" : "asc");
				} else {
					params.delete("sortBy");
					params.delete("sortDir");
				}
			});
		},
		[updateQueryParams],
	);

	const handleStatusTabChange = useCallback(
		(nextTab: ProductStatusTabValue) => {
			updateQueryParams((params) => {
				params.delete("page");
				if (nextTab === "ALL") {
					params.delete("status");
				} else {
					params.set("status", nextTab);
				}
			});
		},
		[updateQueryParams],
	);

	const handleApplyFilters = useCallback(
		(next: ProductFilterValues) => {
			updateQueryParams((params) => {
				params.delete("page");
				if (next.brandId) params.set("brandId", next.brandId);
				else params.delete("brandId");
				if (next.sku) params.set("sku", next.sku);
				else params.delete("sku");
				if (next.fulfillment) params.set("fulfillment", next.fulfillment);
				else params.delete("fulfillment");
			});
		},
		[updateQueryParams],
	);

	const handleClearFilters = useCallback(() => {
		updateQueryParams((params) => {
			params.delete("page");
			params.delete("status");
			params.delete("brandId");
			params.delete("sku");
			params.delete("fulfillment");
		});
	}, [updateQueryParams]);

	const handlePageChange = useCallback(
		(nextPage: number) => {
			updateQueryParams((params) => {
				if (nextPage <= 1) params.delete("page");
				else params.set("page", String(nextPage));
			});
		},
		[updateQueryParams],
	);

	const handlePageSizeChange = useCallback(
		(nextPageSize: number) => {
			updateQueryParams((params) => {
				params.delete("page");
				if (nextPageSize === 20) params.delete("pageSize");
				else params.set("pageSize", String(nextPageSize));
			});
		},
		[updateQueryParams],
	);

	const openProductDrawer = useCallback(
		(productId: string) => {
			const qs = searchParams.toString();
			router.push(
				qs
					? `/products/${productId}/view?${qs}`
					: `/products/${productId}/view`,
				{ scroll: false },
			);
		},
		[router, searchParams],
	);

	const handleCopy = useCallback(
		async (product: ProductListItemDto) => {
			if (!workspaceId || copyingProductId) return;
			setCopyingProductId(product.id);
			try {
				const copied = await copyMutation.mutateAsync(product.id);
				toast.add({
					title: "Product copied",
					description: copied.name,
					type: "success",
					actionProps: {
						children: "View",
						onClick: () => openProductDrawer(copied.id),
					},
				});
			} catch (error) {
				toast.add({
					title: toProductApiError(error).userMessage,
					type: "error",
				});
			} finally {
				setCopyingProductId(null);
			}
		},
		[workspaceId, copyingProductId, copyMutation, openProductDrawer],
	);

	const showInitialLoading =
		isUserLoading || (Boolean(workspaceId) && isLoading);
	const items = data?.items ?? [];
	const total = data?.total ?? 0;

	// TODO(PHASE-5): Until real stock exists, OUT_OF_STOCK matches all and IN_STOCK/LOW_STOCK match none.
	const hasActiveFilters = Boolean(
		parsedQuery.status ||
			parsedQuery.brandId ||
			parsedQuery.sku ||
			parsedQuery.fulfillment,
	);
	const showEmpty =
		!showInitialLoading && !isError && Boolean(workspaceId) && total === 0;

	return (
		<div className="flex flex-col gap-6">
			<PageHeader title="Products" />

			<div className="flex flex-wrap items-center justify-between gap-4">
				<div className="flex flex-col gap-1">
					<h2 className="type-h2 text-foreground">Products</h2>
					<p className="text-sm text-muted-foreground">
						Manage your product catalog, variants, and channel pricing.
					</p>
				</div>
				{workspaceId ? (
					<Button nativeButton={false} render={<Link href="/products/new" />}>
						<AddIcon className="size-4" />
						Create Product
					</Button>
				) : (
					<Button type="button" disabled>
						<AddIcon className="size-4" />
						Create Product
					</Button>
				)}
			</div>

			<div className="flex flex-wrap items-center justify-between gap-3">
				{/* TODO(PHASE-5): Display stock status counts when real stock aggregation is available. */}
				<NavTabs
					items={STATUS_TAB_OPTIONS}
					value={parsedQuery.status ?? "ALL"}
					onValueChange={handleStatusTabChange}
					ariaLabel="Product stock status"
					layoutId="products-status-tabs"
				/>

				<ProductFilterPopover
					workspaceId={workspaceId}
					applied={{
						brandId: parsedQuery.brandId,
						sku: parsedQuery.sku,
						fulfillment: parsedQuery.fulfillment,
					}}
					onApply={handleApplyFilters}
					onClear={() =>
						handleApplyFilters({
							brandId: undefined,
							sku: undefined,
							fulfillment: undefined,
						})
					}
				/>
			</div>

			{isError ? (
				<div className="rounded-2xl border border-border bg-card">
					<Empty className="py-12">
						<EmptyHeader>
							<EmptyTitle>Unable to load products</EmptyTitle>
							<EmptyDescription>
								Something went wrong while fetching your products. Please try
								again.
							</EmptyDescription>
						</EmptyHeader>
						<EmptyContent>
							<Button type="button" variant="outline" onClick={() => refetch()}>
								<RefreshIcon className="size-4" />
								Retry
							</Button>
						</EmptyContent>
					</Empty>
				</div>
			) : showEmpty ? (
				<ProductsEmptyState
					hasActiveFilters={hasActiveFilters}
					onClearFilters={handleClearFilters}
				/>
			) : (
				<ProductsTable
					items={items}
					total={total}
					page={parsedQuery.page}
					pageSize={parsedQuery.pageSize}
					sorting={sorting}
					isLoading={showInitialLoading}
					isRefetching={isFetching && !isLoading}
					copyingProductId={copyingProductId}
					onSortingChange={handleSortingChange}
					onPageChange={handlePageChange}
					onPageSizeChange={handlePageSizeChange}
					onRowClick={(product) => openProductDrawer(product.id)}
					onEdit={(product) => router.push(`/products/${product.id}/edit`)}
					onCopy={handleCopy}
					onDelete={setDeletingProduct}
				/>
			)}

			{workspaceId ? (
				<ProductDeleteDialog
					workspaceId={workspaceId}
					product={deletingProduct}
					onOpenChange={(open) => {
						if (!open) setDeletingProduct(null);
					}}
					onDeleted={() => {
						if (items.length === 1 && parsedQuery.page > 1) {
							handlePageChange(parsedQuery.page - 1);
						}
					}}
				/>
			) : null}
		</div>
	);
}

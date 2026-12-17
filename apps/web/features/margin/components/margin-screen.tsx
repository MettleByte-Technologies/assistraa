"use client";

import { EditIcon, RefreshIcon, TrashIcon } from "@assistra/icons";
import type { RowSelectionState, SortingState } from "@tanstack/react-table";
import {
	type MarginRowDto,
	marginListQuerySchema,
	type UpdateMarginCostsInput,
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
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { PageHeader } from "@/components/page-header";
import { useCurrentUser } from "@/features/auth/hooks";
import { toMarginApiError } from "../errors";
import {
	useCopyMarginVariantMutation,
	useMarginRowsQuery,
	useUpdateMarginCostsMutation,
} from "../hooks";
import { MarginBulkEditDialog } from "./margin-bulk-edit-dialog";
import { MarginDeleteDialog } from "./margin-delete-dialog";
import { MarginEmptyState } from "./margin-empty-state";
import { MarginExportMenu } from "./margin-export-menu";
import {
	MarginFilterPopover,
	type MarginFilterValues,
} from "./margin-filter-popover";
import { MarginTable } from "./margin-table";

const DEFAULT_QUERY = marginListQuerySchema.parse({});

export function MarginScreen() {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	const parsedQuery = useMemo(() => {
		const raw = {
			page: searchParams.get("page") ?? undefined,
			pageSize: searchParams.get("pageSize") ?? undefined,
			brandId: searchParams.get("brandId") ?? undefined,
			asin: searchParams.get("asin") ?? undefined,
			productName: searchParams.get("productName") ?? undefined,
			sku: searchParams.get("sku") ?? undefined,
			cogs: searchParams.get("cogs") ?? undefined,
			sortBy: searchParams.get("sortBy") ?? undefined,
			sortOrder: searchParams.get("sortOrder") ?? undefined,
		};
		const result = marginListQuerySchema.safeParse(raw);
		return result.success ? result.data : DEFAULT_QUERY;
	}, [searchParams]);

	const updateQueryParams = useCallback(
		(mutate: (params: URLSearchParams) => void) => {
			const params = new URLSearchParams(searchParams.toString());
			mutate(params);
			const qs = params.toString();
			router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
		},
		[pathname, router, searchParams],
	);

	const { data: user, isLoading: isUserLoading } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const { data, isLoading, isFetching, isError, refetch } = useMarginRowsQuery(
		workspaceId,
		parsedQuery,
	);

	const { mutateAsync: saveCost } = useUpdateMarginCostsMutation(
		workspaceId ?? "",
	);
	const { mutateAsync: copyVariant } = useCopyMarginVariantMutation(
		workspaceId ?? "",
	);

	const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
	const [copyingVariantId, setCopyingVariantId] = useState<string | null>(null);
	const [deletingRow, setDeletingRow] = useState<MarginRowDto | null>(null);
	const [bulkEditOpen, setBulkEditOpen] = useState(false);
	const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

	const selectedVariantIds = useMemo(
		() => Object.keys(rowSelection).filter((id) => Boolean(rowSelection[id])),
		[rowSelection],
	);

	const sorting: SortingState = useMemo(() => {
		if (
			parsedQuery.sortBy === "sku" ||
			parsedQuery.sortBy === "productName" ||
			parsedQuery.sortBy === "sellingPrice"
		) {
			return [
				{ id: parsedQuery.sortBy, desc: parsedQuery.sortOrder === "desc" },
			];
		}
		return [];
	}, [parsedQuery.sortBy, parsedQuery.sortOrder]);

	const handleSortingChange = useCallback(
		(nextSorting: SortingState) => {
			const first = nextSorting[0];
			updateQueryParams((params) => {
				params.delete("page");
				if (!first) {
					params.delete("sortBy");
					params.delete("sortOrder");
					return;
				}
				params.set("sortBy", first.id);
				params.set("sortOrder", first.desc ? "desc" : "asc");
			});
		},
		[updateQueryParams],
	);

	const handleApplyFilters = useCallback(
		(next: MarginFilterValues) => {
			setRowSelection({});
			updateQueryParams((params) => {
				params.delete("page");
				if (next.brandId) params.set("brandId", next.brandId);
				else params.delete("brandId");
				if (next.asin) params.set("asin", next.asin);
				else params.delete("asin");
				if (next.productName) params.set("productName", next.productName);
				else params.delete("productName");
				if (next.sku) params.set("sku", next.sku);
				else params.delete("sku");
				if (next.cogs !== undefined) params.set("cogs", String(next.cogs));
				else params.delete("cogs");
			});
		},
		[updateQueryParams],
	);

	const handleClearFilters = useCallback(() => {
		setRowSelection({});
		updateQueryParams((params) => {
			params.delete("page");
			params.delete("brandId");
			params.delete("asin");
			params.delete("productName");
			params.delete("sku");
			params.delete("cogs");
		});
	}, [updateQueryParams]);

	const handlePageChange = useCallback(
		(nextPage: number) => {
			setRowSelection({});
			updateQueryParams((params) => {
				if (nextPage <= 1) params.delete("page");
				else params.set("page", String(nextPage));
			});
		},
		[updateQueryParams],
	);

	const handlePageSizeChange = useCallback(
		(nextPageSize: number) => {
			setRowSelection({});
			updateQueryParams((params) => {
				params.delete("page");
				if (nextPageSize === 20) params.delete("pageSize");
				else params.set("pageSize", String(nextPageSize));
			});
		},
		[updateQueryParams],
	);

	const handleSaveCost = useCallback(
		(variantId: string, input: UpdateMarginCostsInput) =>
			saveCost({ variantId, input }),
		[saveCost],
	);

	const handleCopy = useCallback(
		async (row: MarginRowDto) => {
			if (!workspaceId || copyingVariantId) return;
			setCopyingVariantId(row.variantId);
			try {
				const copy = await copyVariant(row.variantId);
				toast.add({
					title: "Variant copied",
					description: `${row.sku} → ${copy.sku}`,
					type: "success",
				});
			} catch (error) {
				toast.add({
					title: toMarginApiError(error).userMessage,
					type: "error",
				});
			} finally {
				setCopyingVariantId(null);
			}
		},
		[workspaceId, copyingVariantId, copyVariant],
	);

	const showInitialLoading =
		isUserLoading || (Boolean(workspaceId) && isLoading);
	const items = data?.items ?? [];
	const total = data?.total ?? 0;
	const hasActiveFilters = Boolean(
		parsedQuery.brandId ||
			parsedQuery.asin ||
			parsedQuery.productName ||
			parsedQuery.sku ||
			parsedQuery.cogs !== undefined,
	);

	const handleDeleted = useCallback(
		(deletedCount: number) => {
			const remainingOnPage = Math.max(0, items.length - deletedCount);
			setRowSelection({});
			if (remainingOnPage === 0 && parsedQuery.page > 1) {
				handlePageChange(parsedQuery.page - 1);
			}
		},
		[items.length, parsedQuery.page, handlePageChange],
	);

	return (
		<div className="flex flex-col gap-6">
			<PageHeader title="Margin" />

			<div className="flex flex-wrap items-center justify-between gap-4">
				<div className="flex flex-col gap-1">
					<h2 className="type-h2 text-foreground">Margin</h2>
					<p className="text-sm text-muted-foreground">
						Review and edit costs for every variant in one place.
					</p>
				</div>
				<MarginExportMenu workspaceId={workspaceId} query={parsedQuery} />
			</div>

			<div className="flex flex-wrap items-center justify-between gap-3">
				<MarginFilterPopover
					workspaceId={workspaceId}
					applied={{
						brandId: parsedQuery.brandId,
						asin: parsedQuery.asin,
						productName: parsedQuery.productName,
						sku: parsedQuery.sku,
						cogs: parsedQuery.cogs,
					}}
					onApply={handleApplyFilters}
					onClear={handleClearFilters}
				/>
			</div>

			{isError ? (
				<div className="rounded-2xl border border-border bg-card">
					<Empty className="py-12">
						<EmptyHeader>
							<EmptyTitle>Unable to load margin data</EmptyTitle>
							<EmptyDescription>
								Something went wrong while fetching your variants. Please try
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
			) : !showInitialLoading && workspaceId && total === 0 ? (
				<MarginEmptyState
					hasActiveFilters={hasActiveFilters}
					onClearFilters={handleClearFilters}
				/>
			) : (
				<MarginTable
					items={items}
					total={total}
					page={parsedQuery.page}
					pageSize={parsedQuery.pageSize}
					sorting={sorting}
					rowSelection={rowSelection}
					isLoading={showInitialLoading}
					isRefetching={isFetching && !isLoading}
					copyingVariantId={copyingVariantId}
					onSortingChange={handleSortingChange}
					onRowSelectionChange={setRowSelection}
					onPageChange={handlePageChange}
					onPageSizeChange={handlePageSizeChange}
					onSaveCost={handleSaveCost}
					onCopy={handleCopy}
					onDelete={setDeletingRow}
				/>
			)}

			{workspaceId ? (
				<>
					<BulkActionBar
						selectedCount={selectedVariantIds.length}
						itemLabel="Variant"
						onClearSelection={() => setRowSelection({})}
					>
						<Button
							type="button"
							variant="outline"
							size="sm"
							className="px-4"
							onClick={() => setBulkEditOpen(true)}
						>
							<EditIcon className="size-4" />
							Edit
						</Button>
						<Button
							type="button"
							variant="destructive"
							size="sm"
							className="px-4"
							onClick={() => setBulkDeleteOpen(true)}
						>
							<TrashIcon className="size-4" />
							Delete
						</Button>
					</BulkActionBar>

					<MarginBulkEditDialog
						workspaceId={workspaceId}
						variantIds={selectedVariantIds}
						open={bulkEditOpen}
						onOpenChange={setBulkEditOpen}
						onUpdated={() => setRowSelection({})}
					/>

					<MarginDeleteDialog
						workspaceId={workspaceId}
						variantIds={deletingRow ? [deletingRow.variantId] : []}
						open={Boolean(deletingRow)}
						onOpenChange={(open) => {
							if (!open) setDeletingRow(null);
						}}
						onDeleted={() => handleDeleted(1)}
					/>

					<MarginDeleteDialog
						workspaceId={workspaceId}
						variantIds={selectedVariantIds}
						open={bulkDeleteOpen}
						onOpenChange={setBulkDeleteOpen}
						onDeleted={() => handleDeleted(selectedVariantIds.length)}
					/>
				</>
			) : null}
		</div>
	);
}

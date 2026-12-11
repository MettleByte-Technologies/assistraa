"use client";

import { AddIcon, RefreshIcon } from "@assistra/icons";
import type { SortingState } from "@tanstack/react-table";
import { paginationQuerySchema, type WarehouseDto } from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@workspace/ui/components/empty";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { useCurrentUser } from "@/features/auth/hooks";
import { useWarehousesQuery } from "../hooks";
import { WarehouseDeleteDialog } from "./warehouse-delete-dialog";
import { WarehouseFormDialog } from "./warehouse-form-dialog";
import { WarehouseViewDialog } from "./warehouse-view-dialog";
import { WarehousesEmptyState } from "./warehouses-empty-state";
import { WarehousesTable } from "./warehouses-table";

const DEFAULT_PAGE_SIZE = paginationQuerySchema.parse({}).pageSize;

export function WarehousesScreen() {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	const page = useMemo(() => {
		const raw = searchParams.get("page");
		const parsed = paginationQuerySchema.safeParse({
			page: raw ?? undefined,
			pageSize: DEFAULT_PAGE_SIZE,
		});
		return parsed.success ? parsed.data.page : 1;
	}, [searchParams]);

	const setPage = useCallback(
		(nextPage: number) => {
			const params = new URLSearchParams(searchParams.toString());
			if (nextPage <= 1) {
				params.delete("page");
			} else {
				params.set("page", String(nextPage));
			}
			const qs = params.toString();
			router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
		},
		[pathname, router, searchParams],
	);

	const [search, setSearch] = useState("");
	const deferredSearch = useDeferredValue(search);
	const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
	const [sorting, setSorting] = useState<SortingState>([
		{ id: "name", desc: false },
	]);
	const activeSort = sorting[0];
	const sortBy =
		activeSort?.id === "address1" || activeSort?.id === "status"
			? activeSort.id
			: "name";
	const sortOrder = activeSort?.desc ? "desc" : "asc";

	const { data: user, isLoading: isUserLoading } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const { data, isLoading, isFetching, isError, refetch } = useWarehousesQuery(
		workspaceId,
		{
			page,
			pageSize,
			search: deferredSearch.trim() || undefined,
			sortBy,
			sortOrder,
		},
	);

	const [formOpen, setFormOpen] = useState(false);
	const [editingWarehouse, setEditingWarehouse] = useState<WarehouseDto | null>(
		null,
	);
	const [viewingWarehouse, setViewingWarehouse] = useState<WarehouseDto | null>(
		null,
	);
	const [deletingWarehouse, setDeletingWarehouse] =
		useState<WarehouseDto | null>(null);

	const handleCreate = () => {
		setEditingWarehouse(null);
		setFormOpen(true);
	};

	const handleView = (warehouse: WarehouseDto) => {
		setViewingWarehouse(warehouse);
	};

	const handleEdit = (warehouse: WarehouseDto) => {
		setEditingWarehouse(warehouse);
		setFormOpen(true);
	};

	const handleDelete = (warehouse: WarehouseDto) => {
		setDeletingWarehouse(warehouse);
	};

	const showInitialLoading =
		isUserLoading || (Boolean(workspaceId) && isLoading);
	const items = data?.items ?? [];
	const total = data?.total ?? 0;
	const hasActiveSearch = deferredSearch.trim().length > 0;
	const showEmpty =
		!showInitialLoading &&
		!isError &&
		Boolean(workspaceId) &&
		total === 0 &&
		!hasActiveSearch;

	return (
		<div className="flex flex-col gap-6">
			<PageHeader title="Warehouse" />

			<div className="flex flex-wrap items-center justify-between gap-4">
				<div className="flex flex-col gap-1">
					<h2 className="type-h2 text-foreground">Warehouses</h2>
					<p className="text-sm text-muted-foreground">
						Storage locations used for stock and dispatch.
					</p>
				</div>
				<Button type="button" onClick={handleCreate} disabled={!workspaceId}>
					<AddIcon className="size-4" />
					Create Warehouse
				</Button>
			</div>

			{isError ? (
				<div className="rounded-2xl border border-border bg-card">
					<Empty className="py-12">
						<EmptyHeader>
							<EmptyTitle>Unable to load warehouses</EmptyTitle>
							<EmptyDescription>
								Something went wrong while fetching your warehouses. Please try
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
				<WarehousesEmptyState onCreate={handleCreate} />
			) : (
				<WarehousesTable
					items={items}
					total={total}
					page={page}
					pageSize={pageSize}
					search={search}
					sorting={sorting}
					isLoading={showInitialLoading}
					isRefetching={isFetching && !showInitialLoading}
					onSearchChange={(nextSearch) => {
						setSearch(nextSearch);
						if (page !== 1) setPage(1);
					}}
					onSortingChange={(nextSorting) => {
						setSorting(nextSorting);
						if (page !== 1) setPage(1);
					}}
					onPageChange={setPage}
					onPageSizeChange={(nextSize) => {
						setPageSize(nextSize);
						if (page !== 1) setPage(1);
					}}
					onView={handleView}
					onEdit={handleEdit}
					onDelete={handleDelete}
				/>
			)}

			{workspaceId ? (
				<WarehouseFormDialog
					workspaceId={workspaceId}
					open={formOpen}
					warehouse={editingWarehouse}
					onOpenChange={(nextOpen) => {
						setFormOpen(nextOpen);
						if (!nextOpen) {
							setEditingWarehouse(null);
						}
					}}
				/>
			) : null}

			<WarehouseViewDialog
				warehouse={viewingWarehouse}
				onOpenChange={(nextOpen) => {
					if (!nextOpen) {
						setViewingWarehouse(null);
					}
				}}
				onEdit={handleEdit}
			/>
			{workspaceId ? (
				<WarehouseDeleteDialog
					workspaceId={workspaceId}
					warehouse={deletingWarehouse}
					onOpenChange={(nextOpen) => {
						if (!nextOpen) {
							setDeletingWarehouse(null);
						}
					}}
					onDeleted={() => {
						if (items.length === 1 && page > 1) {
							setPage(page - 1);
						}
					}}
				/>
			) : null}
		</div>
	);
}

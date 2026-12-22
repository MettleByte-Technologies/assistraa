"use client";

import { AddIcon, EditIcon, MoreIcon, TrashIcon } from "@assistra/icons";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import {
	formatCents,
	type PoItemDto,
	paginationQuerySchema,
} from "@workspace/shared";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { toast } from "@workspace/ui/components/toast";
import { useDeferredValue, useMemo, useState } from "react";
import { DataTable, DataTableColumnHeader } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { useCurrentUser } from "@/features/auth/hooks";
import { getPoErrorMessage } from "../errors";
import { useDeletePoItemMutation, usePoItemsQuery } from "../hooks";
import { PoDeleteDialog } from "./po-delete-dialog";
import { PoItemFormDialog } from "./po-item-form-dialog";

const DEFAULT_PAGE_SIZE = paginationQuerySchema.parse({}).pageSize;

export function PoItemsScreen() {
	const { data: user } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
	const [search, setSearch] = useState("");
	const deferredSearch = useDeferredValue(search);
	const [sorting, setSorting] = useState<SortingState>([
		{ id: "name", desc: false },
	]);

	const activeSort = sorting[0];
	const sortBy =
		activeSort?.id === "cogsCents" || activeSort?.id === "createdAt"
			? activeSort.id
			: "name";
	const sortOrder = activeSort?.desc ? "desc" : "asc";

	const { data, isLoading, isFetching } = usePoItemsQuery(workspaceId, {
		page,
		pageSize,
		search: deferredSearch.trim() || undefined,
		sortBy,
		sortOrder,
	});

	const deleteMutation = useDeletePoItemMutation(workspaceId ?? "");

	const [formOpen, setFormOpen] = useState(false);
	const [editingItem, setEditingItem] = useState<PoItemDto | null>(null);
	const [deletingItem, setDeletingItem] = useState<PoItemDto | null>(null);

	const columns = useMemo<ColumnDef<PoItemDto, unknown>[]>(
		() => [
			{
				id: "brand",
				header: "Brand",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="text-sm text-muted-foreground">
						{row.original.brandName}
					</span>
				),
			},
			{
				id: "name",
				accessorKey: "name",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Item Name" />
				),
				cell: ({ row }) => (
					<span className="font-medium text-foreground">
						{row.original.name}
					</span>
				),
			},
			{
				id: "sku",
				header: "SKU",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="font-mono text-xs text-muted-foreground">
						{row.original.sku ?? "—"}
					</span>
				),
			},
			{
				id: "itemCode",
				header: "Item ID",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="font-mono text-xs text-foreground">
						{row.original.itemCode}
					</span>
				),
			},
			{
				id: "cogsCents",
				accessorKey: "cogsCents",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="COGS" />
				),
				cell: ({ row }) => (
					<span className="tabular-nums text-foreground">
						{formatCents(row.original.cogsCents)}
					</span>
				),
			},
			{
				id: "msrpCents",
				header: "MSRP",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="tabular-nums text-muted-foreground">
						{row.original.msrpCents !== null
							? formatCents(row.original.msrpCents)
							: "—"}
					</span>
				),
			},
			{
				id: "packSize",
				header: "PACK",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="tabular-nums text-muted-foreground">
						{row.original.packSize ?? "—"}
					</span>
				),
			},
			{
				id: "actions",
				header: "Actions",
				enableSorting: false,
				cell: ({ row }) => (
					<DropdownMenu>
						<DropdownMenuTrigger
							render={<Button variant="ghost" size="icon-sm" />}
						>
							<MoreIcon className="size-4" />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							<DropdownMenuItem
								onClick={() => {
									setEditingItem(row.original);
									setFormOpen(true);
								}}
							>
								<EditIcon className="mr-2 size-4" />
								Edit
							</DropdownMenuItem>
							<DropdownMenuItem
								className="text-destructive focus:text-destructive"
								onClick={() => setDeletingItem(row.original)}
							>
								<TrashIcon className="mr-2 size-4" />
								Delete
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				),
			},
		],
		[],
	);

	const total = data?.total ?? 0;
	const pageCount = Math.max(1, Math.ceil(total / pageSize));

	const handleConfirmDelete = async () => {
		if (!deletingItem || !workspaceId) return;
		try {
			await deleteMutation.mutateAsync(deletingItem.id);
			toast.add({ title: "PO item deleted", type: "success" });
			setDeletingItem(null);
		} catch (error) {
			toast.add({ title: getPoErrorMessage(error), type: "error" });
		}
	};

	return (
		<div className="space-y-6">
			<PageHeader title="PO Items" />

			<div className="flex flex-wrap items-center justify-between gap-4">
				<p className="text-sm text-muted-foreground">
					Manage purchase order items, brands, SKUs, and default COGS.
				</p>
				<div className="flex items-center gap-2">
					<Button variant="outline" disabled>
						Import CSV
						<Badge variant="secondary" className="ml-2 text-[10px]">
							Coming Soon
						</Badge>
					</Button>
					<Button
						onClick={() => {
							setEditingItem(null);
							setFormOpen(true);
						}}
						disabled={!workspaceId}
					>
						<AddIcon className="mr-1.5 size-4" />
						Create New
					</Button>
				</div>
			</div>

			<DataTable
				columns={columns}
				data={data?.items ?? []}
				isLoading={isLoading}
				isFetching={isFetching && !isLoading}
				search={{
					value: search,
					placeholder: "Search items by name, SKU, Item ID, or brand...",
					onChange: (val) => {
						setSearch(val);
						setPage(1);
					},
				}}
				sorting={{
					value: sorting,
					onChange: setSorting,
				}}
				pagination={{
					pageIndex: page - 1,
					pageSize,
					pageCount,
					totalRows: total,
					onPageChange: (nextIdx) => setPage(nextIdx + 1),
					onPageSizeChange: (nextSize) => {
						setPageSize(nextSize);
						setPage(1);
					},
				}}
			/>

			{workspaceId ? (
				<PoItemFormDialog
					open={formOpen}
					workspaceId={workspaceId}
					item={editingItem}
					onOpenChange={setFormOpen}
				/>
			) : null}

			<PoDeleteDialog
				open={Boolean(deletingItem)}
				title="Delete PO Item"
				description={`Are you sure you want to delete "${deletingItem?.name ?? ""}"?`}
				isDeleting={deleteMutation.isPending}
				onOpenChange={(open) => {
					if (!open) setDeletingItem(null);
				}}
				onConfirm={handleConfirmDelete}
			/>
		</div>
	);
}

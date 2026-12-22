"use client";

import { AddIcon, EditIcon, MoreIcon, TrashIcon } from "@assistra/icons";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import {
	paginationQuerySchema,
	type SupplierDto,
	type SupplierStatusFilter,
} from "@workspace/shared";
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
import { NavTabs, type NavTabValueItem } from "@/components/nav-tabs";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { useCurrentUser } from "@/features/auth/hooks";
import { getPoErrorMessage } from "../errors";
import { useDeleteSupplierMutation, useSuppliersQuery } from "../hooks";
import { PO_PAYMENT_TERM_LABELS } from "../labels";
import { PoDeleteDialog } from "./po-delete-dialog";
import { SupplierFormDialog } from "./supplier-form-dialog";

const DEFAULT_PAGE_SIZE = paginationQuerySchema.parse({}).pageSize;

const STATUS_TAB_OPTIONS: readonly NavTabValueItem<
	SupplierStatusFilter | "ALL"
>[] = [
	{ label: "All", value: "ALL" },
	{ label: "Active", value: "ACTIVE" },
	{ label: "Inactive", value: "INACTIVE" },
];

export function SuppliersScreen() {
	const { data: user } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
	const [search, setSearch] = useState("");
	const deferredSearch = useDeferredValue(search);
	const [statusFilter, setStatusFilter] = useState<
		SupplierStatusFilter | "ALL"
	>("ALL");
	const [sorting, setSorting] = useState<SortingState>([
		{ id: "name", desc: false },
	]);

	const activeSort = sorting[0];
	const sortBy = activeSort?.id === "createdAt" ? "createdAt" : "name";
	const sortOrder = activeSort?.desc ? "desc" : "asc";

	const { data, isLoading, isFetching } = useSuppliersQuery(workspaceId, {
		page,
		pageSize,
		search: deferredSearch.trim() || undefined,
		status: statusFilter === "ALL" ? undefined : statusFilter,
		sortBy,
		sortOrder,
	});

	const deleteMutation = useDeleteSupplierMutation(workspaceId ?? "");

	const [formOpen, setFormOpen] = useState(false);
	const [editingSupplier, setEditingSupplier] = useState<SupplierDto | null>(
		null,
	);
	const [deletingSupplier, setDeletingSupplier] = useState<SupplierDto | null>(
		null,
	);

	const columns = useMemo<ColumnDef<SupplierDto, unknown>[]>(
		() => [
			{
				id: "rowNumber",
				header: "#",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="tabular-nums text-muted-foreground">
						{(page - 1) * pageSize + row.index + 1}
					</span>
				),
			},
			{
				id: "name",
				accessorKey: "name",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Supplier" />
				),
				cell: ({ row }) => (
					<div className="flex flex-col">
						<span className="font-medium text-foreground">
							{row.original.name}
						</span>
						<span className="text-xs text-muted-foreground">
							{row.original.code}
						</span>
					</div>
				),
			},
			{
				id: "contact",
				header: "Contact",
				enableSorting: false,
				cell: ({ row }) => (
					<div className="flex flex-col text-xs">
						<span className="text-foreground">{row.original.email}</span>
						<span className="text-muted-foreground">{row.original.phone}</span>
					</div>
				),
			},
			{
				id: "location",
				header: "Location",
				enableSorting: false,
				cell: ({ row }) => {
					const loc = [row.original.city, row.original.state]
						.filter(Boolean)
						.join(", ");
					return (
						<span className="text-sm text-muted-foreground">
							{loc || row.original.country}
						</span>
					);
				},
			},
			{
				id: "term",
				header: "Term",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="text-sm text-foreground">
						{row.original.paymentTerms
							? PO_PAYMENT_TERM_LABELS[row.original.paymentTerms]
							: "—"}
					</span>
				),
			},
			{
				id: "status",
				header: "Status",
				enableSorting: false,
				cell: ({ row }) => (
					<StatusBadge
						status={row.original.isActive ? "ACTIVE" : "INACTIVE"}
						tone={row.original.isActive ? "success" : "neutral"}
						label={row.original.isActive ? "Active" : "Inactive"}
					/>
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
									setEditingSupplier(row.original);
									setFormOpen(true);
								}}
							>
								<EditIcon className="mr-2 size-4" />
								Edit
							</DropdownMenuItem>
							<DropdownMenuItem
								className="text-destructive focus:text-destructive"
								onClick={() => setDeletingSupplier(row.original)}
							>
								<TrashIcon className="mr-2 size-4" />
								Delete
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				),
			},
		],
		[page, pageSize],
	);

	const total = data?.total ?? 0;
	const pageCount = Math.max(1, Math.ceil(total / pageSize));

	const handleConfirmDelete = async () => {
		if (!deletingSupplier || !workspaceId) return;
		try {
			await deleteMutation.mutateAsync(deletingSupplier.id);
			toast.add({ title: "Supplier deleted", type: "success" });
			setDeletingSupplier(null);
		} catch (error) {
			toast.add({ title: getPoErrorMessage(error), type: "error" });
		}
	};

	return (
		<div className="space-y-6">
			<PageHeader title="Suppliers" />

			<div className="flex flex-wrap items-center justify-between gap-4">
				<p className="text-sm text-muted-foreground">
					Manage supplier profiles, payment terms, and delivery defaults.
				</p>
				<Button
					onClick={() => {
						setEditingSupplier(null);
						setFormOpen(true);
					}}
					disabled={!workspaceId}
				>
					<AddIcon className="mr-1.5 size-4" />
					Add New Supplier
				</Button>
			</div>

			<div className="flex flex-wrap items-center justify-between gap-3">
				<NavTabs
					items={STATUS_TAB_OPTIONS}
					value={statusFilter}
					onValueChange={(v) => {
						setStatusFilter(v);
						setPage(1);
					}}
					ariaLabel="Supplier status filter"
					layoutId="suppliers-status-tabs"
				/>
			</div>

			<DataTable
				columns={columns}
				data={data?.items ?? []}
				isLoading={isLoading}
				isFetching={isFetching && !isLoading}
				search={{
					value: search,
					placeholder: "Search suppliers by name, code, email...",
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
				<SupplierFormDialog
					open={formOpen}
					workspaceId={workspaceId}
					supplier={editingSupplier}
					onOpenChange={setFormOpen}
				/>
			) : null}

			<PoDeleteDialog
				open={Boolean(deletingSupplier)}
				title="Delete Supplier"
				description={`Are you sure you want to delete "${deletingSupplier?.name ?? ""}"? This cannot be undone.`}
				isDeleting={deleteMutation.isPending}
				onOpenChange={(open) => {
					if (!open) setDeletingSupplier(null);
				}}
				onConfirm={handleConfirmDelete}
			/>
		</div>
	);
}

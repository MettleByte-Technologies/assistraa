"use client";

import { AddIcon, EditIcon, MoreIcon, TrashIcon } from "@assistra/icons";
import { IconDownload, IconSettings } from "@tabler/icons-react";
import type {
	ColumnDef,
	RowSelectionState,
	SortingState,
} from "@tanstack/react-table";
import {
	type PurchaseOrderListItemDto,
	type PurchaseOrderStatus,
	paginationQuerySchema,
	purchaseOrderStatusValues,
	type ReconStatus,
} from "@workspace/shared";
import { Alert, AlertDescription } from "@workspace/ui/components/alert";
import { Button } from "@workspace/ui/components/button";
import { DateRangePicker } from "@workspace/ui/components/date-picker";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { toast } from "@workspace/ui/components/toast";
import { useDeferredValue, useMemo, useState } from "react";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { DataTable, DataTableColumnHeader } from "@/components/data-table";
import { NavTabs, type NavTabValueItem } from "@/components/nav-tabs";
import { PageHeader } from "@/components/page-header";
import { type BadgeTone, StatusBadge } from "@/components/status-badge";
import { useCurrentUser } from "@/features/auth/hooks";
import { exportPurchaseOrdersCsv } from "../api";
import { getPoErrorMessage } from "../errors";
import {
	useDeletePurchaseOrderMutation,
	usePurchaseOrdersQuery,
} from "../hooks";
import {
	formatPoCurrency,
	PO_STATUS_LABELS,
	RECON_STATUS_LABELS,
} from "../labels";
import { PoDeleteDialog } from "./po-delete-dialog";
import { PoEmptyState } from "./po-empty-state";
import { PoKpiCards } from "./po-kpi-cards";
import { PoSettingsDialog } from "./po-settings-dialog";
import { PoWizardDialog } from "./po-wizard-dialog";

const DEFAULT_PAGE_SIZE = paginationQuerySchema.parse({}).pageSize;

const PO_STATUS_TAB_OPTIONS: readonly NavTabValueItem<
	PurchaseOrderStatus | "ALL"
>[] = [
	{ label: "All", value: "ALL" },
	...purchaseOrderStatusValues.map((s) => ({
		label: PO_STATUS_LABELS[s],
		value: s,
	})),
];

const PO_STATUS_TONE: Record<PurchaseOrderStatus, BadgeTone> = {
	DRAFT: "neutral",
	SENT: "info",
	CONFIRMED: "warning",
	PAID: "success",
};

const RECON_TONE: Record<ReconStatus, BadgeTone> = {
	MATCHED: "success",
	VARIANCE: "warning",
	AWAITING: "neutral",
	DISPUTED: "destructive",
};

export function PurchaseOrdersScreen() {
	const { data: user } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
	const [search, setSearch] = useState("");
	const deferredSearch = useDeferredValue(search);
	const [statusFilter, setStatusFilter] = useState<PurchaseOrderStatus | "ALL">(
		"ALL",
	);
	const [dateFrom, setDateFrom] = useState("");
	const [dateTo, setDateTo] = useState("");
	const [sorting, setSorting] = useState<SortingState>([
		{ id: "createdAt", desc: true },
	]);
	const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

	const activeSort = sorting[0];
	const sortBy =
		activeSort?.id === "poNumber" ||
		activeSort?.id === "poDate" ||
		activeSort?.id === "totalCents"
			? activeSort.id
			: "createdAt";
	const sortOrder = activeSort?.desc ? "desc" : "asc";

	const { data, isLoading, isFetching } = usePurchaseOrdersQuery(workspaceId, {
		page,
		pageSize,
		search: deferredSearch.trim() || undefined,
		status: statusFilter === "ALL" ? undefined : statusFilter,
		dateFrom: dateFrom || undefined,
		dateTo: dateTo || undefined,
		sortBy,
		sortOrder,
	});

	const deleteMutation = useDeletePurchaseOrderMutation(workspaceId ?? "");

	const [settingsOpen, setSettingsOpen] = useState(false);
	const [wizardOpen, setWizardOpen] = useState(false);
	const [editingPoId, setEditingPoId] = useState<string | null>(null);
	const [deletingPo, setDeletingPo] = useState<PurchaseOrderListItemDto | null>(
		null,
	);
	const [exportingCsv, setExportingCsv] = useState(false);

	const items = data?.items ?? [];
	const hasSettings = data?.hasSettings ?? false;
	const hasActiveFilters = Boolean(
		deferredSearch.trim() || statusFilter !== "ALL" || dateFrom || dateTo,
	);
	const showEmpty = !isLoading && items.length === 0 && !hasActiveFilters;

	const selectedIds = useMemo(
		() => Object.keys(rowSelection).filter((id) => rowSelection[id]),
		[rowSelection],
	);

	const columns = useMemo<ColumnDef<PurchaseOrderListItemDto, unknown>[]>(
		() => [
			{
				id: "poNumber",
				accessorKey: "poNumber",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="PO Number" />
				),
				cell: ({ row }) => (
					<span className="font-medium text-foreground">
						{row.original.poNumber}
					</span>
				),
			},
			{
				id: "supplier",
				header: "Supplier",
				enableSorting: false,
				cell: ({ row }) => row.original.supplierName,
			},
			{
				id: "poDate",
				accessorKey: "poDate",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="PO Date" />
				),
				cell: ({ row }) => (
					<span className="tabular-nums text-muted-foreground">
						{row.original.poDate}
					</span>
				),
			},
			{
				id: "deliveryTo",
				header: "Delivery To",
				enableSorting: false,
				cell: ({ row }) => row.original.warehouseName,
			},
			{
				id: "totalCents",
				accessorKey: "totalCents",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="PO Amount" />
				),
				cell: ({ row }) => (
					<span className="font-medium tabular-nums">
						{formatPoCurrency(row.original.totalCents, row.original.currency)}
					</span>
				),
			},
			{
				id: "invoiceAmountCents",
				header: "Invoice Amount",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="tabular-nums text-muted-foreground">
						{formatPoCurrency(
							row.original.invoiceAmountCents,
							row.original.currency,
						)}
					</span>
				),
			},
			{
				id: "paidAmountCents",
				header: "Paid",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="tabular-nums text-muted-foreground">
						{formatPoCurrency(
							row.original.paidAmountCents,
							row.original.currency,
						)}
					</span>
				),
			},
			{
				id: "reconStatus",
				header: "Recon",
				enableSorting: false,
				cell: ({ row }) => (
					<StatusBadge
						status={row.original.reconStatus}
						tone={RECON_TONE[row.original.reconStatus]}
						label={RECON_STATUS_LABELS[row.original.reconStatus]}
					/>
				),
			},
			{
				id: "status",
				header: "PO Status",
				enableSorting: false,
				cell: ({ row }) => (
					<StatusBadge
						status={row.original.status}
						tone={PO_STATUS_TONE[row.original.status]}
						label={PO_STATUS_LABELS[row.original.status]}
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
									setEditingPoId(row.original.id);
									setWizardOpen(true);
								}}
							>
								<EditIcon className="mr-2 size-4" />
								Edit
							</DropdownMenuItem>
							<DropdownMenuItem
								className="text-destructive focus:text-destructive"
								onClick={() => setDeletingPo(row.original)}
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

	const handleExportCsv = async () => {
		if (!workspaceId || selectedIds.length === 0) return;
		setExportingCsv(true);
		try {
			const blob = await exportPurchaseOrdersCsv(workspaceId, {
				ids: selectedIds,
			});
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = "purchase-orders.csv";
			a.click();
			URL.revokeObjectURL(url);
			toast.add({ title: "Purchase orders exported", type: "success" });
		} catch (error) {
			toast.add({ title: getPoErrorMessage(error), type: "error" });
		} finally {
			setExportingCsv(false);
		}
	};

	const handleConfirmDelete = async () => {
		if (!deletingPo || !workspaceId) return;
		try {
			await deleteMutation.mutateAsync(deletingPo.id);
			toast.add({ title: "Purchase order deleted", type: "success" });
			setDeletingPo(null);
		} catch (error) {
			toast.add({ title: getPoErrorMessage(error), type: "error" });
		}
	};

	return (
		<div className="space-y-6">
			<PageHeader title="Purchase Orders" />

			<div className="flex flex-wrap items-center justify-between gap-4">
				<p className="text-sm text-muted-foreground">
					Create, track, and email purchase orders to suppliers.
				</p>
				<div className="flex items-center gap-2">
					<Button
						variant="outline"
						onClick={() => setSettingsOpen(true)}
						disabled={!workspaceId}
					>
						<IconSettings className="mr-1.5 size-4" />
						PO Settings
					</Button>
					<Button
						onClick={() => {
							setEditingPoId(null);
							setWizardOpen(true);
						}}
						disabled={!workspaceId || !hasSettings}
					>
						<AddIcon className="mr-1.5 size-4" />
						Create Purchase Order
					</Button>
				</div>
			</div>

			{workspaceId && data && !hasSettings ? (
				<Alert>
					<AlertDescription className="flex flex-wrap items-center justify-between gap-2">
						<span>
							Configure <strong>PO &amp; Invoice Settings</strong> before
							creating your first purchase order.
						</span>
						<Button
							size="sm"
							variant="outline"
							onClick={() => setSettingsOpen(true)}
						>
							Configure PO Settings
						</Button>
					</AlertDescription>
				</Alert>
			) : null}

			<PoKpiCards kpis={data?.kpis} />

			<div className="flex flex-wrap items-center justify-between gap-3">
				<NavTabs
					items={PO_STATUS_TAB_OPTIONS}
					value={statusFilter}
					onValueChange={(v) => {
						setStatusFilter(v);
						setPage(1);
					}}
					ariaLabel="Purchase order status filter"
					layoutId="purchase-orders-status-tabs"
				/>
			</div>

			{showEmpty ? (
				<PoEmptyState
					hasSettings={hasSettings}
					onOpenSettings={() => setSettingsOpen(true)}
					onCreatePo={() => {
						setEditingPoId(null);
						setWizardOpen(true);
					}}
				/>
			) : (
				<DataTable
					columns={columns}
					data={items}
					isLoading={isLoading}
					isFetching={isFetching && !isLoading}
					getRowId={(row) => row.id}
					enableRowSelection
					rowSelection={{
						value: rowSelection,
						onChange: setRowSelection,
					}}
					sorting={{
						value: sorting,
						onChange: setSorting,
					}}
					search={{
						value: search,
						placeholder: "Search by PO number, supplier, or warehouse...",
						onChange: (val) => {
							setSearch(val);
							setPage(1);
						},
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
					toolbarRight={
						<div className="flex items-center gap-2">
							<DateRangePicker
								from={dateFrom}
								to={dateTo}
								placeholder="Filter by PO date"
								className="w-60"
								onChange={({ from, to }) => {
									setDateFrom(from);
									setDateTo(to);
									setPage(1);
								}}
							/>
							{dateFrom || dateTo ? (
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={() => {
										setDateFrom("");
										setDateTo("");
										setPage(1);
									}}
								>
									Clear
								</Button>
							) : null}
						</div>
					}
				/>
			)}

			<BulkActionBar
				selectedCount={selectedIds.length}
				itemLabel="purchase order"
				onClearSelection={() => setRowSelection({})}
			>
				<Button size="sm" onClick={handleExportCsv} disabled={exportingCsv}>
					<IconDownload className="mr-1.5 size-4" />
					Export as CSV
				</Button>
			</BulkActionBar>

			{workspaceId ? (
				<>
					<PoSettingsDialog
						open={settingsOpen}
						workspaceId={workspaceId}
						onOpenChange={setSettingsOpen}
					/>
					<PoWizardDialog
						open={wizardOpen}
						workspaceId={workspaceId}
						editingPoId={editingPoId}
						onOpenChange={setWizardOpen}
					/>
				</>
			) : null}

			<PoDeleteDialog
				open={Boolean(deletingPo)}
				title="Delete Purchase Order"
				description={`Are you sure you want to delete "${deletingPo?.poNumber ?? ""}"?`}
				isDeleting={deleteMutation.isPending}
				onOpenChange={(open) => {
					if (!open) setDeletingPo(null);
				}}
				onConfirm={handleConfirmDelete}
			/>
		</div>
	);
}

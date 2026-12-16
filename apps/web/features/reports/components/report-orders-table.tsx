"use client";

import { TrashIcon } from "@assistra/icons";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import {
	formatCents,
	isCancelledStatus,
	type ReportOrderLineDto,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { type ReactNode, useMemo } from "react";
import {
	DataTable,
	DataTableColumnHeader,
	type DataTableColumnMeta,
} from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { formatReportSingleDate, formatSignedCents } from "../format";
import { REPORT_COST_STATUS_LABELS } from "../labels";

interface ReportOrdersTableProps {
	items: ReportOrderLineDto[];
	total: number;
	page: number;
	pageSize: number;
	search: string;
	sorting: SortingState;
	canDelete: boolean;
	isLoading: boolean;
	isRefetching: boolean;
	toolbarRight?: ReactNode;
	emptySlot?: ReactNode;
	onSearchChange: (nextSearch: string) => void;
	onSortingChange: (nextSorting: SortingState) => void;
	onPageChange: (nextPage: number) => void;
	onPageSizeChange: (nextPageSize: number) => void;
	onDeleteLine: (line: ReportOrderLineDto) => void;
}

export function ReportOrdersTable({
	items,
	total,
	page,
	pageSize,
	search,
	sorting,
	canDelete,
	isLoading,
	isRefetching,
	toolbarRight,
	emptySlot,
	onSearchChange,
	onSortingChange,
	onPageChange,
	onPageSizeChange,
	onDeleteLine,
}: ReportOrdersTableProps) {
	const pageCount = Math.max(1, Math.ceil(total / pageSize));

	const columns = useMemo<ColumnDef<ReportOrderLineDto, unknown>[]>(() => {
		const baseColumns: ColumnDef<ReportOrderLineDto, unknown>[] = [
			{
				id: "orderId",
				accessorKey: "orderId",
				meta: { sticky: "left" } satisfies DataTableColumnMeta,
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Order ID" />
				),
				cell: ({ row }) => (
					<span className="whitespace-nowrap font-medium text-foreground tabular-nums">
						{row.original.orderId}
					</span>
				),
			},
			{
				id: "orderDate",
				accessorKey: "orderDate",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Order Date" />
				),
				cell: ({ row }) => (
					<span className="whitespace-nowrap text-muted-foreground tabular-nums">
						{formatReportSingleDate(row.original.orderDate)}
					</span>
				),
			},
			{
				id: "status",
				accessorKey: "status",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Status" />
				),
				cell: ({ row }) => {
					const cancelled = isCancelledStatus(row.original.status);
					return (
						<StatusBadge
							status={row.original.status}
							label={row.original.status}
							tone={cancelled ? "destructive" : "neutral"}
						/>
					);
				},
			},
			{
				id: "productName",
				accessorKey: "productName",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Product" />
				),
				cell: ({ row }) => (
					<div className="flex max-w-[260px] flex-col">
						<span
							className="truncate font-medium text-foreground"
							title={row.original.productName}
						>
							{row.original.productName}
						</span>
						{row.original.variantName ? (
							<span
								className="truncate text-xs text-muted-foreground"
								title={row.original.variantName}
							>
								{row.original.variantName}
							</span>
						) : null}
					</div>
				),
			},
			{
				id: "sku",
				accessorKey: "sku",
				enableSorting: false,
				header: "SKU",
				cell: ({ row }) => (
					<span className="whitespace-nowrap font-mono text-xs text-foreground">
						{row.original.sku}
					</span>
				),
			},
			{
				id: "quantity",
				accessorKey: "quantity",
				enableSorting: false,
				header: () => <div className="text-right">Qty</div>,
				cell: ({ row }) => (
					<div className="text-right tabular-nums text-foreground">
						{row.original.quantity.toLocaleString()}
					</div>
				),
			},
			{
				id: "sellingPriceCents",
				accessorKey: "sellingPriceCents",
				enableSorting: false,
				header: () => (
					<div className="whitespace-nowrap text-right">Selling Price</div>
				),
				cell: ({ row }) => {
					const cancelled = isCancelledStatus(row.original.status);
					return (
						<div
							className={cn(
								"whitespace-nowrap text-right tabular-nums",
								cancelled ? "text-destructive" : "text-foreground",
							)}
						>
							{formatCents(row.original.sellingPriceCents)}
						</div>
					);
				},
			},
			{
				id: "discountCents",
				accessorKey: "discountCents",
				enableSorting: false,
				header: () => <div className="text-right">Discount</div>,
				cell: ({ row }) => {
					const cancelled = isCancelledStatus(row.original.status);
					return (
						<div
							className={cn(
								"whitespace-nowrap text-right tabular-nums",
								cancelled ? "text-destructive" : "text-foreground",
							)}
						>
							{formatCents(row.original.discountCents)}
						</div>
					);
				},
			},
			{
				id: "incentiveCents",
				accessorKey: "incentiveCents",
				enableSorting: false,
				header: () => <div className="text-right">Incentive</div>,
				cell: ({ row }) => {
					const cancelled = isCancelledStatus(row.original.status);
					return (
						<div
							className={cn(
								"whitespace-nowrap text-right tabular-nums",
								cancelled ? "text-destructive" : "text-foreground",
							)}
						>
							{formatCents(row.original.incentiveCents)}
						</div>
					);
				},
			},
			{
				id: "lineSalesCents",
				accessorKey: "lineSalesCents",
				enableSorting: false,
				header: () => (
					<div className="whitespace-nowrap text-right">Total Sales</div>
				),
				cell: ({ row }) => {
					const formatted = formatSignedCents(row.original.lineSalesCents);
					return (
						<div
							className={cn(
								"whitespace-nowrap text-right font-medium tabular-nums",
								formatted.isNegative ? "text-destructive" : "text-foreground",
							)}
						>
							{formatted.text}
						</div>
					);
				},
			},
			{
				id: "lineCostCents",
				accessorKey: "lineCostCents",
				enableSorting: false,
				header: () => (
					<div className="whitespace-nowrap text-right">Total Cost</div>
				),
				cell: ({ row }) => {
					const formatted = formatSignedCents(row.original.lineCostCents);
					return (
						<div
							className={cn(
								"whitespace-nowrap text-right tabular-nums",
								formatted.isNegative ? "text-destructive" : "text-foreground",
							)}
						>
							{formatted.text}
						</div>
					);
				},
			},
			{
				id: "costs",
				enableSorting: false,
				header: "Costs",
				cell: ({ row }) => (
					<StatusBadge
						status={row.original.cogsMissing ? "COGS_MISSING" : "OK"}
						label={
							row.original.cogsMissing
								? REPORT_COST_STATUS_LABELS.MISSING
								: REPORT_COST_STATUS_LABELS.OK
						}
						tone={row.original.cogsMissing ? "warning" : "success"}
					/>
				),
			},
		];

		if (canDelete) {
			baseColumns.push({
				id: "actions",
				enableSorting: false,
				header: () => <span className="sr-only">Actions</span>,
				cell: ({ row }) => (
					<div className="flex items-center justify-end">
						<Button
							type="button"
							variant="ghost"
							size="icon"
							aria-label={`Delete order line ${row.original.orderId}`}
							className="size-8 text-muted-foreground hover:text-destructive"
							onClick={() => onDeleteLine(row.original)}
						>
							<TrashIcon className="size-4" />
						</Button>
					</div>
				),
			});
		}

		return baseColumns;
	}, [canDelete, onDeleteLine]);

	return (
		<DataTable
			columns={columns}
			data={items}
			getRowId={(row) => row.id}
			isLoading={isLoading}
			isFetching={isRefetching}
			search={{
				value: search,
				onChange: onSearchChange,
				placeholder: "Search order ID, SKU or product",
			}}
			toolbarRight={toolbarRight}
			sorting={{
				value: sorting,
				onChange: onSortingChange,
			}}
			emptyMessage="No order lines found."
			emptySlot={emptySlot}
			pagination={{
				pageIndex: page - 1,
				pageSize,
				pageCount,
				pageSizeOptions: [25, 50, 100],
				totalRows: total,
				onPageChange: (nextIndex) => onPageChange(nextIndex + 1),
				onPageSizeChange,
			}}
		/>
	);
}

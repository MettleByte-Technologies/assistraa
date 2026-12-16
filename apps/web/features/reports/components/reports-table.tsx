"use client";

import { TrashIcon } from "@assistra/icons";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import type {
	ReportListItemDto,
	ReportStatus,
	SalesChannel,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import Link from "next/link";
import { type ReactNode, useMemo } from "react";
import {
	DataTable,
	DataTableColumnHeader,
	type DataTableColumnMeta,
} from "@/components/data-table";
import { type BadgeTone, StatusBadge } from "@/components/status-badge";
import {
	formatReportDateRange,
	formatReportMetricCell,
	type ReportMetricKey,
} from "../format";
import { REPORT_CHANNEL_LABELS, REPORT_STATUS_LABELS } from "../labels";

const CHANNEL_TONES: Record<SalesChannel, BadgeTone> = {
	AMAZON: "warning",
	SHOPIFY: "success",
	WALMART: "info",
};

const REPORT_STATUS_TONES: Record<ReportStatus, BadgeTone> = {
	DRAFT: "neutral",
	DONE: "success",
};

const METRIC_COLUMNS: ReadonlyArray<{
	id: string;
	title: string;
	key: ReportMetricKey;
}> = [
	{ id: "totalSales", title: "Total Sales", key: "totalSales" },
	{ id: "reimbursements", title: "Reimbursements", key: "reimbursements" },
	{ id: "totalIncome", title: "Total Income", key: "totalIncome" },
	{
		id: "operatingExpense",
		title: "Operating Expense",
		key: "operatingExpense",
	},
	{ id: "fixedExpenses", title: "Fixed Expenses", key: "fixedExpenses" },
	{ id: "totalCost", title: "Total Cost", key: "totalCost" },
	{ id: "netProfit", title: "Net Profits", key: "netProfit" },
	{ id: "netProfitPercent", title: "% Net Profits", key: "netProfitPercent" },
];

interface ReportsTableProps {
	items: ReportListItemDto[];
	total: number;
	page: number;
	pageSize: number;
	search: string;
	sorting: SortingState;
	isLoading: boolean;
	isRefetching: boolean;
	toolbarRight?: ReactNode;
	emptySlot?: ReactNode;
	onSearchChange: (nextSearch: string) => void;
	onSortingChange: (nextSorting: SortingState) => void;
	onPageChange: (nextPage: number) => void;
	onPageSizeChange: (nextPageSize: number) => void;
	onRowClick?: (report: ReportListItemDto) => void;
}

export function ReportsTable({
	items,
	total,
	page,
	pageSize,
	search,
	sorting,
	isLoading,
	isRefetching,
	toolbarRight,
	emptySlot,
	onSearchChange,
	onSortingChange,
	onPageChange,
	onPageSizeChange,
	onRowClick,
}: ReportsTableProps) {
	const pageCount = Math.max(1, Math.ceil(total / pageSize));

	const columns = useMemo<ColumnDef<ReportListItemDto, unknown>[]>(
		() => [
			{
				id: "name",
				accessorKey: "name",
				meta: { sticky: "left" } satisfies DataTableColumnMeta,
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Report Name" />
				),
				cell: ({ row }) => (
					<Link
						href={`/reports/${row.original.id}`}
						onClick={(e) => e.stopPropagation()}
						className="block max-w-[240px] truncate font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						{row.original.name}
					</Link>
				),
			},
			{
				id: "salesChannel",
				accessorKey: "salesChannel",
				enableSorting: false,
				header: "Platform",
				cell: ({ row }) => {
					const channel = row.original.salesChannel;
					return (
						<StatusBadge
							status={channel}
							label={REPORT_CHANNEL_LABELS[channel]}
							tone={CHANNEL_TONES[channel]}
						/>
					);
				},
			},
			{
				id: "dateRange",
				enableSorting: false,
				header: "Date Range",
				cell: ({ row }) => (
					<span className="whitespace-nowrap text-muted-foreground tabular-nums">
						{formatReportDateRange(row.original.dateFrom, row.original.dateTo)}
					</span>
				),
			},
			...METRIC_COLUMNS.map(
				(metric): ColumnDef<ReportListItemDto, unknown> => ({
					id: metric.id,
					enableSorting: false,
					header: () => (
						<span className="whitespace-nowrap">{metric.title}</span>
					),
					cell: ({ row }) => {
						const formatted = formatReportMetricCell(
							row.original.totals,
							metric.key,
						);
						return (
							<span
								className={cn(
									"whitespace-nowrap tabular-nums",
									formatted.isNegative ? "text-destructive" : "text-foreground",
								)}
							>
								{formatted.text}
							</span>
						);
					},
				}),
			),
			{
				id: "status",
				accessorKey: "status",
				enableSorting: false,
				header: "Status",
				cell: ({ row }) => {
					const status = row.original.status;
					return (
						<StatusBadge
							status={status}
							label={REPORT_STATUS_LABELS[status]}
							tone={REPORT_STATUS_TONES[status]}
						/>
					);
				},
			},
			{
				id: "actions",
				enableSorting: false,
				meta: { sticky: "right" } satisfies DataTableColumnMeta,
				header: () => <span className="sr-only">Actions</span>,
				cell: () => (
					<div className="flex items-center justify-end">
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										type="button"
										variant="ghost"
										size="icon"
										aria-disabled="true"
										aria-label="Delete report (coming soon)"
										className="size-8 cursor-not-allowed opacity-50"
										onClick={(e) => {
											e.preventDefault();
											e.stopPropagation();
										}}
									>
										<TrashIcon className="size-4" />
									</Button>
								}
							/>
							<TooltipContent>Coming soon</TooltipContent>
						</Tooltip>
					</div>
				),
			},
		],
		[],
	);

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
				placeholder: "Search reports",
			}}
			toolbarRight={toolbarRight}
			sorting={{
				value: sorting,
				onChange: onSortingChange,
			}}
			emptyMessage={
				search.trim() ? "No reports match your search." : "No reports found."
			}
			emptySlot={emptySlot}
			pagination={{
				pageIndex: page - 1,
				pageSize,
				pageCount,
				totalRows: total,
				onPageChange: (nextIndex) => onPageChange(nextIndex + 1),
				onPageSizeChange,
			}}
			onRowClick={onRowClick}
		/>
	);
}

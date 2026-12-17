"use client";

import { EditIcon, EyeIcon, TrashIcon } from "@assistra/icons";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import type {
	ReportListItemDto,
	ReportStatus,
	SalesChannel,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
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
import { getReportEntryHref } from "../navigation";
import { ReportExportDropdown } from "./report-export-dropdown";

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
	workspaceId: string;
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
	onViewReport: (report: ReportListItemDto) => void;
	onDeleteReport: (report: ReportListItemDto) => void;
}

export function ReportsTable({
	workspaceId,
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
	onViewReport,
	onDeleteReport,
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
					<div className="flex max-w-[240px] flex-col gap-0.5">
						{row.original.status === "DONE" ? (
							<button
								type="button"
								onClick={(e) => {
									e.stopPropagation();
									onViewReport(row.original);
								}}
								className="block truncate text-left font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
							>
								{row.original.name}
							</button>
						) : (
							<Link
								href={getReportEntryHref(row.original)}
								onClick={(e) => e.stopPropagation()}
								className="block truncate font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
							>
								{row.original.name}
							</Link>
						)}
						<span className="truncate text-xs text-muted-foreground tabular-nums">
							{formatReportDateRange(
								row.original.dateFrom,
								row.original.dateTo,
							)}
						</span>
					</div>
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
				id: "export",
				enableSorting: false,
				header: "Export",
				cell: ({ row }) => (
					<ReportExportDropdown
						workspaceId={workspaceId}
						reportId={row.original.id}
						reportName={row.original.name}
						status={row.original.status}
					/>
				),
			},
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
				cell: ({ row }) => {
					const report = row.original;
					const isDone = report.status === "DONE";
					return (
						<div className="flex items-center justify-end gap-1">
							{isDone ? (
								<Button
									type="button"
									variant="ghost"
									size="icon"
									aria-label={`View report ${report.name}`}
									className="size-8 text-muted-foreground hover:text-foreground"
									onClick={(e) => {
										e.stopPropagation();
										onViewReport(report);
									}}
								>
									<EyeIcon className="size-4" />
								</Button>
							) : (
								<Button
									nativeButton={false}
									variant="ghost"
									size="icon"
									aria-label={`Edit report ${report.name}`}
									className="size-8 text-muted-foreground hover:text-foreground"
									render={
										<Link
											href={getReportEntryHref(report)}
											onClick={(e) => e.stopPropagation()}
										/>
									}
								>
									<EditIcon className="size-4" />
								</Button>
							)}
							<Button
								type="button"
								variant="ghost"
								size="icon"
								aria-label={`Delete report ${report.name}`}
								className="size-8 text-muted-foreground hover:text-destructive"
								onClick={(e) => {
									e.stopPropagation();
									onDeleteReport(report);
								}}
							>
								<TrashIcon className="size-4" />
							</Button>
						</div>
					);
				},
			},
		],
		[onDeleteReport, onViewReport, workspaceId],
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

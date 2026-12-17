"use client";

import {
	type ColumnDef,
	type ColumnFiltersState,
	flexRender,
	getCoreRowModel,
	getFilteredRowModel,
	getPaginationRowModel,
	getSortedRowModel,
	type PaginationState,
	type RowSelectionState,
	type SortingState,
	useReactTable,
} from "@tanstack/react-table";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Skeleton } from "@workspace/ui/components/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import { type ReactNode, useMemo, useState } from "react";
import { DataTablePagination } from "./data-table-pagination";
import { DataTableToolbar } from "./data-table-toolbar";

export interface DataTableColumnMeta {
	sticky?: "left" | "right";
	/** Offset class for a second sticky column, e.g. "left-8". */
	stickyOffsetClassName?: string;
}

function getStickyClass(
	meta: unknown,
	variant: "header" | "cell",
): string | undefined {
	const stickyMeta = meta as DataTableColumnMeta | undefined;
	const sticky = stickyMeta?.sticky;
	if (sticky === "left") {
		const offset = stickyMeta?.stickyOffsetClassName ?? "left-0";
		return variant === "header"
			? `sticky ${offset} z-20 bg-muted shadow-[1px_0_0_0_var(--color-border)]`
			: `sticky ${offset} z-10 bg-card shadow-[1px_0_0_0_var(--color-border)]`;
	}
	if (sticky === "right") {
		const offset = stickyMeta?.stickyOffsetClassName ?? "right-0";
		return variant === "header"
			? `sticky ${offset} z-20 bg-muted shadow-[-1px_0_0_0_var(--color-border)]`
			: `sticky ${offset} z-10 bg-card shadow-[-1px_0_0_0_var(--color-border)]`;
	}
	return undefined;
}

export interface DataTableSearchConfig {
	placeholder?: string;
	columnId?: string;
	value?: string;
	onChange?: (value: string) => void;
}

export interface DataTablePaginationConfig {
	pageSize?: number;
	pageSizeOptions?: readonly number[];
	pageIndex?: number;
	pageCount?: number;
	totalRows?: number;
	onPageChange?: (pageIndex: number) => void;
	onPageSizeChange?: (pageSize: number) => void;
}

export interface DataTableSortingConfig {
	value: SortingState;
	onChange: (sorting: SortingState) => void;
}

export interface DataTableRowSelectionConfig {
	value: RowSelectionState;
	onChange: (selection: RowSelectionState) => void;
}

export interface DataTableProps<TData> {
	columns: ColumnDef<TData, unknown>[];
	data: TData[];
	isLoading?: boolean;
	isFetching?: boolean;
	getRowId?: (row: TData, index: number) => string;
	search?: DataTableSearchConfig;
	toolbarLeft?: ReactNode;
	toolbarRight?: ReactNode;
	enableRowSelection?: boolean;
	rowSelection?: DataTableRowSelectionConfig;
	bulkActions?: (
		selectedRows: TData[],
		clearSelection: () => void,
	) => ReactNode;
	pagination?: DataTablePaginationConfig;
	sorting?: DataTableSortingConfig;
	emptyMessage?: string;
	emptySlot?: ReactNode;
	onRowClick?: (row: TData) => void;
	className?: string;
}

export function DataTable<TData>({
	columns,
	data,
	isLoading = false,
	isFetching = false,
	getRowId,
	search,
	toolbarLeft,
	toolbarRight,
	enableRowSelection = false,
	rowSelection: controlledRowSelection,
	bulkActions,
	pagination,
	sorting: controlledSorting,
	emptyMessage = "No results found.",
	emptySlot,
	onRowClick,
	className,
}: DataTableProps<TData>) {
	const [internalSorting, setInternalSorting] = useState<SortingState>([]);
	const sorting = controlledSorting?.value ?? internalSorting;
	const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
	const [internalRowSelection, setInternalRowSelection] =
		useState<RowSelectionState>({});
	const rowSelection = controlledRowSelection?.value ?? internalRowSelection;
	const [internalSearch, setInternalSearch] = useState("");
	const [internalPagination, setInternalPagination] = useState<PaginationState>(
		{
			pageIndex: 0,
			pageSize: pagination?.pageSize ?? 10,
		},
	);

	const isManualPagination = Boolean(pagination?.onPageChange);
	const isManualSearch = Boolean(search?.onChange);

	const effectiveColumns = useMemo<ColumnDef<TData, unknown>[]>(() => {
		if (!enableRowSelection) return columns;
		const selectColumn: ColumnDef<TData, unknown> = {
			id: "__select__",
			header: ({ table }) => (
				<Checkbox
					checked={table.getIsAllPageRowsSelected()}
					indeterminate={
						table.getIsSomePageRowsSelected() &&
						!table.getIsAllPageRowsSelected()
					}
					onCheckedChange={(checked) =>
						table.toggleAllPageRowsSelected(Boolean(checked))
					}
					aria-label="Select all rows"
				/>
			),
			cell: ({ row }) => (
				<Checkbox
					checked={row.getIsSelected()}
					onClick={(e) => e.stopPropagation()}
					onCheckedChange={(checked) => row.toggleSelected(Boolean(checked))}
					aria-label="Select row"
				/>
			),
			enableSorting: false,
			enableHiding: false,
		};
		return [selectColumn, ...columns];
	}, [columns, enableRowSelection]);

	const activePagination: PaginationState = isManualPagination
		? {
				pageIndex: pagination?.pageIndex ?? 0,
				pageSize: pagination?.pageSize ?? 10,
			}
		: internalPagination;

	const skeletonColumnKeys = useMemo(
		() => effectiveColumns.map((col, i) => col.id ?? `sk-col-${i}`),
		[effectiveColumns],
	);

	const table = useReactTable({
		data,
		columns: effectiveColumns,
		getRowId,
		state: {
			sorting,
			columnFilters,
			rowSelection,
			...(pagination ? { pagination: activePagination } : {}),
		},
		onSortingChange: controlledSorting
			? (updater) =>
					controlledSorting.onChange(
						typeof updater === "function" ? updater(sorting) : updater,
					)
			: setInternalSorting,
		onColumnFiltersChange: setColumnFilters,
		onRowSelectionChange: controlledRowSelection
			? (updater) =>
					controlledRowSelection.onChange(
						typeof updater === "function" ? updater(rowSelection) : updater,
					)
			: setInternalRowSelection,
		...(pagination && !isManualPagination
			? { onPaginationChange: setInternalPagination }
			: {}),
		manualPagination: isManualPagination,
		manualSorting: Boolean(controlledSorting),
		manualFiltering: isManualSearch,
		pageCount: isManualPagination ? (pagination?.pageCount ?? 1) : undefined,
		getCoreRowModel: getCoreRowModel(),
		...(!controlledSorting ? { getSortedRowModel: getSortedRowModel() } : {}),
		...(isManualSearch ? {} : { getFilteredRowModel: getFilteredRowModel() }),
		...(pagination && !isManualPagination
			? { getPaginationRowModel: getPaginationRowModel() }
			: {}),
	});

	const searchValue = isManualSearch ? (search?.value ?? "") : internalSearch;

	const handleSearchChange = (value: string) => {
		if (isManualSearch) {
			search?.onChange?.(value);
			return;
		}
		setInternalSearch(value);
		if (search?.columnId) {
			table.getColumn(search.columnId)?.setFilterValue(value);
		} else {
			table.setGlobalFilter(value);
		}
		if (pagination && !isManualPagination) {
			setInternalPagination((prev) => ({ ...prev, pageIndex: 0 }));
		}
	};

	const selectedRows = table
		.getFilteredSelectedRowModel()
		.rows.map((r) => r.original);
	const clearSelection = () => {
		if (controlledRowSelection) {
			controlledRowSelection.onChange({});
		} else {
			setInternalRowSelection({});
		}
	};

	const resolvedPageCount = isManualPagination
		? (pagination?.pageCount ?? 1)
		: table.getPageCount();

	const handlePageChange = (nextPageIndex: number) => {
		if (isManualPagination) {
			pagination?.onPageChange?.(nextPageIndex);
		} else {
			table.setPageIndex(nextPageIndex);
		}
	};

	const handlePageSizeChange = (nextPageSize: number) => {
		if (pagination?.onPageSizeChange) {
			pagination.onPageSizeChange(nextPageSize);
		} else if (!isManualPagination) {
			setInternalPagination({ pageIndex: 0, pageSize: nextPageSize });
		}
	};

	const resolvedTotalRows = isManualPagination
		? pagination?.totalRows
		: table.getFilteredRowModel().rows.length;

	const showInitialSkeleton = isLoading && data.length === 0;
	const showRefetchIndicator = isFetching && data.length > 0;

	return (
		<div
			className={cn(
				"overflow-hidden rounded-[14px] border border-border bg-card",
				className,
			)}
		>
			<DataTableToolbar
				showSearch={Boolean(search)}
				searchValue={searchValue}
				onSearchChange={handleSearchChange}
				searchPlaceholder={search?.placeholder}
				toolbarLeft={toolbarLeft}
				toolbarRight={toolbarRight}
				selectedCount={selectedRows.length}
				bulkActions={
					bulkActions ? bulkActions(selectedRows, clearSelection) : null
				}
				pageSize={pagination ? activePagination.pageSize : undefined}
				pageSizeOptions={pagination?.pageSizeOptions}
				totalRows={pagination ? resolvedTotalRows : undefined}
				onPageSizeChange={pagination ? handlePageSizeChange : undefined}
			/>

			<Table>
				<TableHeader>
					{table.getHeaderGroups().map((headerGroup) => (
						<TableRow
							key={headerGroup.id}
							className="border-y border-border bg-muted/50 hover:bg-muted/50"
						>
							{headerGroup.headers.map((header) => {
								const sorted = header.column.getIsSorted();
								const ariaSort = header.column.getCanSort()
									? sorted === "asc"
										? "ascending"
										: sorted === "desc"
											? "descending"
											: "none"
									: undefined;
								return (
									<TableHead
										key={header.id}
										aria-sort={ariaSort}
										className={cn(
											"h-11 px-4 text-xs font-medium text-muted-foreground",
											getStickyClass(header.column.columnDef.meta, "header"),
										)}
									>
										{header.isPlaceholder
											? null
											: flexRender(
													header.column.columnDef.header,
													header.getContext(),
												)}
									</TableHead>
								);
							})}
						</TableRow>
					))}
				</TableHeader>
				<TableBody
					className={cn(
						"transition-opacity duration-150",
						showRefetchIndicator && "opacity-70",
					)}
				>
					{showInitialSkeleton ? (
						["sk-1", "sk-2", "sk-3", "sk-4", "sk-5"].map((rowKey) => (
							<TableRow key={rowKey}>
								{skeletonColumnKeys.map((colKey) => (
									<TableCell key={`${rowKey}-${colKey}`} className="px-4 py-3">
										<Skeleton className="h-5 w-full max-w-[140px]" />
									</TableCell>
								))}
							</TableRow>
						))
					) : table.getRowModel().rows.length === 0 ? (
						<TableRow className="hover:bg-transparent">
							<TableCell
								colSpan={effectiveColumns.length}
								className="px-4 py-12 text-center text-sm text-muted-foreground"
							>
								{emptySlot ?? emptyMessage}
							</TableCell>
						</TableRow>
					) : (
						table.getRowModel().rows.map((row) => (
							<TableRow
								key={row.id}
								data-state={row.getIsSelected() ? "selected" : undefined}
								onClick={
									onRowClick ? () => onRowClick(row.original) : undefined
								}
								className={cn(
									"border-b border-border/70 transition-colors last:border-b-0 hover:bg-muted/40 data-[state=selected]:bg-primary/5",
									onRowClick && "cursor-pointer",
								)}
							>
								{row.getVisibleCells().map((cell) => (
									<TableCell
										key={cell.id}
										className={cn(
											"px-4 py-3 text-[13px]",
											getStickyClass(cell.column.columnDef.meta, "cell"),
										)}
									>
										{flexRender(cell.column.columnDef.cell, cell.getContext())}
									</TableCell>
								))}
							</TableRow>
						))
					)}
				</TableBody>
			</Table>

			{pagination ? (
				<DataTablePagination
					pageIndex={activePagination.pageIndex}
					pageCount={resolvedPageCount}
					onPageChange={handlePageChange}
					totalRows={pagination.totalRows}
				/>
			) : null}
		</div>
	);
}

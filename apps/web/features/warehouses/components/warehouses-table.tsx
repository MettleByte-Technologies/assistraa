"use client";

import { EditIcon, EyeIcon, MoreIcon, TrashIcon } from "@assistra/icons";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import type { WarehouseDto } from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { useMemo } from "react";
import { DataTable, DataTableColumnHeader } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { WAREHOUSE_STATUS_LABELS } from "../labels";

interface WarehousesTableProps {
	items: WarehouseDto[];
	total: number;
	page: number;
	pageSize: number;
	search: string;
	sorting: SortingState;
	isLoading: boolean;
	isRefetching: boolean;
	onSearchChange: (nextSearch: string) => void;
	onSortingChange: (nextSorting: SortingState) => void;
	onPageChange: (nextPage: number) => void;
	onPageSizeChange: (nextPageSize: number) => void;
	onView: (warehouse: WarehouseDto) => void;
	onEdit: (warehouse: WarehouseDto) => void;
	onDelete: (warehouse: WarehouseDto) => void;
}

function formatSingleLineAddress(warehouse: WarehouseDto): string {
	return `${warehouse.address1}, ${warehouse.city}, ${warehouse.state} ${warehouse.pinCode}`;
}

export function WarehousesTable({
	items,
	total,
	page,
	pageSize,
	search,
	sorting,
	isLoading,
	isRefetching,
	onSearchChange,
	onSortingChange,
	onPageChange,
	onPageSizeChange,
	onView,
	onEdit,
	onDelete,
}: WarehousesTableProps) {
	const pageCount = Math.max(1, Math.ceil(total / pageSize));

	const columns = useMemo<ColumnDef<WarehouseDto, unknown>[]>(
		() => [
			{
				id: "no",
				header: "No",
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
					<DataTableColumnHeader column={column} title="Name" />
				),
				cell: ({ row }) => (
					<span className="font-medium text-foreground">
						{row.original.name}
					</span>
				),
			},
			{
				id: "address1",
				accessorKey: "address1",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Address" />
				),
				cell: ({ row }) => {
					const address = formatSingleLineAddress(row.original);
					return (
						<Tooltip>
							<TooltipTrigger
								render={
									<span className="block max-w-[260px] truncate text-muted-foreground sm:max-w-[360px]" />
								}
							>
								{address}
							</TooltipTrigger>
							<TooltipContent>{address}</TooltipContent>
						</Tooltip>
					);
				},
			},
			{
				id: "status",
				accessorKey: "status",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Status" />
				),
				cell: ({ row }) => (
					<StatusBadge
						status={row.original.status}
						label={WAREHOUSE_STATUS_LABELS[row.original.status]}
					/>
				),
			},
			{
				id: "actions",
				enableSorting: false,
				header: () => <span className="sr-only">Actions</span>,
				cell: ({ row }) => {
					const warehouse = row.original;
					return (
						<div className="flex justify-end">
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button
											type="button"
											variant="ghost"
											size="icon-sm"
											aria-label={`Actions for ${warehouse.name}`}
										/>
									}
								>
									<MoreIcon className="size-4" />
								</DropdownMenuTrigger>
								<DropdownMenuContent align="end">
									<DropdownMenuItem onClick={() => onView(warehouse)}>
										<EyeIcon className="size-4" />
										View
									</DropdownMenuItem>
									<DropdownMenuItem onClick={() => onEdit(warehouse)}>
										<EditIcon className="size-4" />
										Edit
									</DropdownMenuItem>
									<DropdownMenuItem
										variant="destructive"
										onClick={() => onDelete(warehouse)}
									>
										<TrashIcon className="size-4" />
										Delete
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						</div>
					);
				},
			},
		],
		[page, pageSize, onView, onEdit, onDelete],
	);

	return (
		<TooltipProvider>
			<DataTable
				columns={columns}
				data={items}
				isLoading={isLoading}
				isFetching={isRefetching}
				getRowId={(row) => row.id}
				search={{
					value: search,
					onChange: onSearchChange,
					placeholder: "Search warehouses...",
				}}
				sorting={{
					value: sorting,
					onChange: onSortingChange,
				}}
				emptyMessage={
					search.trim()
						? "No warehouses match your search."
						: "No warehouses found."
				}
				pagination={{
					pageIndex: page - 1,
					pageSize,
					pageCount,
					totalRows: total,
					onPageChange: (nextIndex) => onPageChange(nextIndex + 1),
					onPageSizeChange,
				}}
			/>
		</TooltipProvider>
	);
}

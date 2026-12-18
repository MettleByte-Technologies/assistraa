"use client";

import { TrashIcon } from "@assistra/icons";
import type {
	ColumnDef,
	RowSelectionState,
	SortingState,
} from "@tanstack/react-table";
import {
	type FulfillmentType,
	formatCents,
	type InventoryRowDto,
	type InventoryWarehouseDto,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { cn } from "@workspace/ui/lib/utils";
import { type ReactNode, useMemo } from "react";
import {
	DataTable,
	DataTableColumnHeader,
	type DataTableColumnMeta,
} from "@/components/data-table";
import { InventoryFulfillmentSelect } from "./inventory-fulfillment-select";
import { InventoryStockCell } from "./inventory-stock-cell";

function RightAlignedValue({
	children,
	bold = false,
}: {
	children: ReactNode;
	bold?: boolean;
}) {
	return (
		<span
			className={cn(
				"block text-right whitespace-nowrap tabular-nums",
				bold ? "font-medium text-foreground" : "text-muted-foreground",
			)}
		>
			{children}
		</span>
	);
}

interface InventoryTableProps {
	items: InventoryRowDto[];
	warehouses: InventoryWarehouseDto[];
	total: number;
	page: number;
	pageSize: number;
	sorting: SortingState;
	rowSelection: RowSelectionState;
	isLoading: boolean;
	isRefetching: boolean;
	onSortingChange: (nextSorting: SortingState) => void;
	onRowSelectionChange: (nextSelection: RowSelectionState) => void;
	onPageChange: (nextPage: number) => void;
	onPageSizeChange: (nextPageSize: number) => void;
	onSaveStock: (
		variantId: string,
		warehouseId: string,
		quantity: number,
	) => Promise<unknown>;
	onSaveFulfillment: (
		variantId: string,
		fulfillment: FulfillmentType,
	) => Promise<unknown>;
	onDelete: (row: InventoryRowDto) => void;
}

export function InventoryTable({
	items,
	warehouses,
	total,
	page,
	pageSize,
	sorting,
	rowSelection,
	isLoading,
	isRefetching,
	onSortingChange,
	onRowSelectionChange,
	onPageChange,
	onPageSizeChange,
	onSaveStock,
	onSaveFulfillment,
	onDelete,
}: InventoryTableProps) {
	const pageCount = Math.max(1, Math.ceil(total / pageSize));

	const columns = useMemo<ColumnDef<InventoryRowDto, unknown>[]>(() => {
		const buildStockColumn = (
			warehouse: InventoryWarehouseDto,
		): ColumnDef<InventoryRowDto, unknown> => ({
			id: `warehouse-${warehouse.id}`,
			header: () => <span className="block text-right">{warehouse.name}</span>,
			enableSorting: false,
			cell: ({ row }) => (
				<div className="flex justify-end">
					<InventoryStockCell
						variantId={row.original.variantId}
						productName={row.original.productName}
						variantName={row.original.variantName}
						warehouseId={warehouse.id}
						warehouseName={warehouse.name}
						quantity={row.original.stocks[warehouse.id] ?? 0}
						rowIndex={row.index}
						onSave={onSaveStock}
					/>
				</div>
			),
		});

		return [
			{
				id: "select",
				meta: { sticky: "left" } satisfies DataTableColumnMeta,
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
						onCheckedChange={(checked) => row.toggleSelected(Boolean(checked))}
						aria-label="Select row"
					/>
				),
				enableSorting: false,
			},
			{
				id: "productName",
				accessorKey: "productName",
				meta: {
					sticky: "left",
					stickyOffsetClassName: "left-8",
				} satisfies DataTableColumnMeta,
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Product" />
				),
				cell: ({ row }) => (
					<div className="flex max-w-[260px] flex-col gap-0.5">
						<span className="truncate font-medium text-foreground">
							{row.original.productName}
						</span>
						<span className="truncate text-xs text-muted-foreground">
							{row.original.variantName}
						</span>
						<span className="truncate font-mono text-[11px] text-muted-foreground">
							{row.original.sku}
						</span>
					</div>
				),
			},
			{
				id: "fulfillment",
				accessorKey: "fulfillment",
				header: "Fulfillment",
				enableSorting: false,
				cell: ({ row }) => (
					<InventoryFulfillmentSelect
						variantId={row.original.variantId}
						value={row.original.fulfillment}
						onSave={onSaveFulfillment}
					/>
				),
			},
			{
				id: "asin",
				accessorKey: "asin",
				header: "ASIN",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="text-muted-foreground">
						{row.original.asin ?? "—"}
					</span>
				),
			},
			{
				id: "brandName",
				accessorKey: "brandName",
				header: "Brand",
				enableSorting: false,
			},
			{
				id: "salesPrice",
				header: () => <span className="block text-right">Sales Price</span>,
				enableSorting: false,
				cell: ({ row }) => (
					<RightAlignedValue>
						{formatCents(row.original.salesPrice)}
					</RightAlignedValue>
				),
			},
			{
				id: "variantTypeName",
				accessorKey: "variantTypeName",
				header: "Variant Type",
				enableSorting: false,
			},
			...warehouses.map(buildStockColumn),
			{
				id: "totalStock",
				header: () => <span className="block text-right">Total Stock</span>,
				enableSorting: false,
				cell: ({ row }) => (
					<RightAlignedValue bold>{row.original.totalStock}</RightAlignedValue>
				),
			},
			{
				id: "value",
				header: () => <span className="block text-right">Value</span>,
				enableSorting: false,
				cell: ({ row }) => (
					<RightAlignedValue>
						{formatCents(row.original.value)}
					</RightAlignedValue>
				),
			},
			{
				id: "actions",
				meta: { sticky: "right" } satisfies DataTableColumnMeta,
				enableSorting: false,
				header: () => <span className="sr-only">Actions</span>,
				cell: ({ row }) => (
					<div className="flex justify-end">
						<Button
							type="button"
							variant="ghost"
							size="icon-sm"
							aria-label={`Delete ${row.original.sku}`}
							onClick={(event) => {
								event.stopPropagation();
								onDelete(row.original);
							}}
						>
							<TrashIcon className="size-4" />
						</Button>
					</div>
				),
			},
		];
	}, [warehouses, onSaveStock, onSaveFulfillment, onDelete]);

	return (
		<DataTable
			columns={columns}
			data={items}
			getRowId={(row) => row.variantId}
			rowSelection={{ value: rowSelection, onChange: onRowSelectionChange }}
			isLoading={isLoading}
			isFetching={isRefetching}
			sorting={{ value: sorting, onChange: onSortingChange }}
			emptyMessage="No variants found."
			pagination={{
				pageIndex: page - 1,
				pageSize,
				pageCount,
				totalRows: total,
				onPageChange: (nextIndex) => onPageChange(nextIndex + 1),
				onPageSizeChange,
			}}
		/>
	);
}

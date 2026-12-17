"use client";

import { CopyIcon, MoreIcon, TrashIcon } from "@assistra/icons";
import { IconLoader2 } from "@tabler/icons-react";
import type {
	ColumnDef,
	RowSelectionState,
	SortingState,
} from "@tanstack/react-table";
import {
	type FulfillmentType,
	formatCents,
	MARGIN_EDITABLE_FIELD_LABELS,
	type MarginEditableField,
	type MarginRowDto,
	type UpdateMarginCostsInput,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { cn } from "@workspace/ui/lib/utils";
import { type ReactNode, useMemo } from "react";
import {
	DataTable,
	DataTableColumnHeader,
	type DataTableColumnMeta,
} from "@/components/data-table";
import { type BadgeTone, StatusBadge } from "@/components/status-badge";
import { FULFILLMENT_LABELS } from "../labels";
import { MarginCostCell } from "./margin-cost-cell";

const FULFILLMENT_TONES: Record<FulfillmentType, BadgeTone> = {
	DROPSHIP: "success",
	FBA: "info",
	FBM: "warning",
	WFS: "violet",
};

function RightAlignedValue({
	children,
	bold = false,
	negative = false,
}: {
	children: ReactNode;
	bold?: boolean;
	negative?: boolean;
}) {
	return (
		<span
			className={cn(
				"block text-right whitespace-nowrap tabular-nums",
				negative
					? "text-destructive"
					: bold
						? "font-medium text-foreground"
						: "text-muted-foreground",
			)}
		>
			{children}
		</span>
	);
}

interface MarginTableProps {
	items: MarginRowDto[];
	total: number;
	page: number;
	pageSize: number;
	sorting: SortingState;
	rowSelection: RowSelectionState;
	isLoading: boolean;
	isRefetching: boolean;
	copyingVariantId: string | null;
	onSortingChange: (nextSorting: SortingState) => void;
	onRowSelectionChange: (nextSelection: RowSelectionState) => void;
	onPageChange: (nextPage: number) => void;
	onPageSizeChange: (nextPageSize: number) => void;
	onSaveCost: (
		variantId: string,
		input: UpdateMarginCostsInput,
	) => Promise<unknown>;
	onCopy: (row: MarginRowDto) => void;
	onDelete: (row: MarginRowDto) => void;
}

export function MarginTable({
	items,
	total,
	page,
	pageSize,
	sorting,
	rowSelection,
	isLoading,
	isRefetching,
	copyingVariantId,
	onSortingChange,
	onRowSelectionChange,
	onPageChange,
	onPageSizeChange,
	onSaveCost,
	onCopy,
	onDelete,
}: MarginTableProps) {
	const pageCount = Math.max(1, Math.ceil(total / pageSize));

	const columns = useMemo<ColumnDef<MarginRowDto, unknown>[]>(() => {
		const buildCostColumn = (
			field: MarginEditableField,
		): ColumnDef<MarginRowDto, unknown> => ({
			id: field,
			header: ({ column }) =>
				field === "sellingPrice" ? (
					<div className="flex justify-end">
						<DataTableColumnHeader
							column={column}
							title={MARGIN_EDITABLE_FIELD_LABELS[field]}
						/>
					</div>
				) : (
					<span className="block text-right">
						{MARGIN_EDITABLE_FIELD_LABELS[field]}
					</span>
				),
			enableSorting: field === "sellingPrice",
			cell: ({ row }) => (
				<div className="flex justify-end">
					<MarginCostCell
						row={row.original}
						field={field}
						rowIndex={row.index}
						onSave={onSaveCost}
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
				id: "brandName",
				accessorKey: "brandName",
				header: "Brand",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="text-foreground">{row.original.brandName}</span>
				),
			},
			{
				id: "fulfillment",
				accessorKey: "fulfillment",
				header: "Fulfillment",
				enableSorting: false,
				cell: ({ row }) => {
					const fulfillment = row.original.fulfillment;
					return (
						<StatusBadge
							status={fulfillment}
							label={FULFILLMENT_LABELS[fulfillment]}
							tone={FULFILLMENT_TONES[fulfillment]}
						/>
					);
				},
			},
			buildCostColumn("sellingPrice"),
			buildCostColumn("shippingCharged"),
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
				id: "marginAmount",
				header: () => <span className="block text-right">Margin Amount</span>,
				enableSorting: false,
				cell: ({ row }) => (
					<RightAlignedValue negative={row.original.marginAmount < 0}>
						{formatCents(row.original.marginAmount)}
					</RightAlignedValue>
				),
			},
			{
				id: "marginPercent",
				header: () => <span className="block text-right">Margin %</span>,
				enableSorting: false,
				cell: ({ row }) => {
					const percent = row.original.marginPercent;
					return (
						<RightAlignedValue negative={(percent ?? 0) < 0}>
							{percent === null ? "—" : `${percent.toFixed(2)}%`}
						</RightAlignedValue>
					);
				},
			},
			buildCostColumn("mapPrice"),
			{
				id: "sellerFee",
				header: () => <span className="block text-right">Seller Fees</span>,
				enableSorting: false,
				cell: ({ row }) => (
					<RightAlignedValue>
						{formatCents(row.original.sellerFee)}
					</RightAlignedValue>
				),
			},
			buildCostColumn("cogs"),
			buildCostColumn("prepAndLabel"),
			buildCostColumn("channelInbound"),
			buildCostColumn("shippingCost"),
			buildCostColumn("inboundWarehouse"),
			buildCostColumn("otherCosts"),
			{
				id: "totalCosts",
				header: () => <span className="block text-right">Total Costs</span>,
				enableSorting: false,
				cell: ({ row }) => (
					<RightAlignedValue bold>
						{formatCents(row.original.totalCosts)}
					</RightAlignedValue>
				),
			},
			{
				id: "actions",
				meta: { sticky: "right" } satisfies DataTableColumnMeta,
				enableSorting: false,
				header: () => <span className="sr-only">Actions</span>,
				cell: ({ row }) => {
					const item = row.original;
					const isCopying = copyingVariantId === item.variantId;
					return (
						<div className="flex justify-end">
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button
											type="button"
											variant="ghost"
											size="icon-sm"
											aria-label={`Actions for ${item.sku}`}
											disabled={isCopying}
											onClick={(e) => e.stopPropagation()}
										/>
									}
								>
									{isCopying ? (
										<IconLoader2 className="size-4 animate-spin" />
									) : (
										<MoreIcon className="size-4" />
									)}
								</DropdownMenuTrigger>
								<DropdownMenuContent
									align="end"
									onClick={(e) => e.stopPropagation()}
								>
									<DropdownMenuItem
										disabled={isCopying}
										onClick={() => onCopy(item)}
									>
										<CopyIcon className="size-4" />
										Copy
									</DropdownMenuItem>
									<DropdownMenuItem
										variant="destructive"
										disabled={isCopying}
										onClick={() => onDelete(item)}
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
		];
	}, [copyingVariantId, onSaveCost, onCopy, onDelete]);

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

"use client";

import { CopyIcon, EditIcon, MoreIcon, TrashIcon } from "@assistra/icons";
import { IconLoader2, IconPackage } from "@tabler/icons-react";
import type {
	ColumnDef,
	RowSelectionState,
	SortingState,
} from "@tanstack/react-table";
import {
	type FulfillmentType,
	formatCents,
	type ProductListItemDto,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@workspace/ui/components/popover";
import { useMemo } from "react";
import { DataTable, DataTableColumnHeader } from "@/components/data-table";
import { type BadgeTone, StatusBadge } from "@/components/status-badge";
import { FULFILLMENT_LABELS } from "../labels";

const FULFILLMENT_TONES: Record<FulfillmentType, BadgeTone> = {
	DROPSHIP: "success",
	FBA: "info",
	FBM: "warning",
	WFS: "violet",
};

interface ProductsTableProps {
	items: ProductListItemDto[];
	total: number;
	page: number;
	pageSize: number;
	search: string;
	sorting: SortingState;
	rowSelection?: RowSelectionState;
	isLoading: boolean;
	isRefetching: boolean;
	copyingProductId: string | null;
	onSearchChange: (nextSearch: string) => void;
	onSortingChange: (nextSorting: SortingState) => void;
	onRowSelectionChange?: (nextSelection: RowSelectionState) => void;
	onPageChange: (nextPage: number) => void;
	onPageSizeChange: (nextPageSize: number) => void;
	onRowClick: (product: ProductListItemDto) => void;
	onEdit: (product: ProductListItemDto) => void;
	onCopy: (product: ProductListItemDto) => void;
	onDelete: (product: ProductListItemDto) => void;
}

export function ProductsTable({
	items,
	total,
	page,
	pageSize,
	search,
	sorting,
	rowSelection,
	isLoading,
	isRefetching,
	copyingProductId,
	onSearchChange,
	onSortingChange,
	onRowSelectionChange,
	onPageChange,
	onPageSizeChange,
	onRowClick,
	onEdit,
	onCopy,
	onDelete,
}: ProductsTableProps) {
	const pageCount = Math.max(1, Math.ceil(total / pageSize));

	const columns = useMemo<ColumnDef<ProductListItemDto, unknown>[]>(
		() => [
			{
				id: "name",
				accessorKey: "name",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Product" />
				),
				cell: ({ row }) => {
					const product = row.original;
					return (
						<div className="flex items-center gap-3">
							{product.image ? (
								// eslint-disable-next-line @next/next/no-img-element
								<img
									src={product.image}
									alt={product.name}
									className="size-10 shrink-0 rounded-lg border border-border object-cover"
								/>
							) : (
								<div
									aria-hidden="true"
									className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground"
								>
									<IconPackage className="size-4" />
								</div>
							)}
							<div className="flex min-w-0 flex-col">
								<span className="truncate font-medium text-foreground">
									{product.name}
								</span>
								<span className="font-mono text-xs text-muted-foreground">
									{product.asin ?? "—"}
								</span>
							</div>
						</div>
					);
				},
			},
			{
				id: "brand",
				header: "Brand",
				enableSorting: false,
				cell: ({ row }) => (
					<span className="text-foreground">{row.original.brand.name}</span>
				),
			},
			{
				id: "sellingPrice",
				header: "Selling Price",
				enableSorting: false,
				cell: ({ row }) => {
					const product = row.original;
					return (
						<div className="flex items-center gap-2">
							<span className="font-medium tabular-nums text-foreground">
								{formatCents(product.minSellingPrice)}
							</span>
							{product.variantCount > 1 ? (
								<Popover>
									<PopoverTrigger
										render={
											<button
												type="button"
												onClick={(e) => e.stopPropagation()}
												className="inline-flex items-center rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
											/>
										}
									>
										+{product.variantCount} variants
									</PopoverTrigger>
									<PopoverContent
										align="start"
										className="w-72 p-3"
										onClick={(e) => e.stopPropagation()}
									>
										<div className="flex flex-col gap-2">
											<p className="text-xs font-medium text-muted-foreground">
												Variants ({product.variantCount})
											</p>
											<ul className="flex max-h-60 flex-col divide-y divide-border overflow-y-auto">
												{product.variants.map((variant) => (
													<li
														key={variant.id}
														className="flex items-center justify-between gap-3 py-1.5 text-xs"
													>
														<div className="min-w-0">
															<p className="truncate font-medium text-foreground">
																{variant.name}
															</p>
															<p className="truncate font-mono text-[11px] text-muted-foreground">
																{variant.sku}
															</p>
														</div>
														<span className="shrink-0 font-medium tabular-nums text-foreground">
															{formatCents(variant.sellingPrice)}
														</span>
													</li>
												))}
											</ul>
										</div>
									</PopoverContent>
								</Popover>
							) : null}
						</div>
					);
				},
			},
			{
				id: "fulfillment",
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
			{
				id: "actions",
				enableSorting: false,
				header: () => <span className="sr-only">Actions</span>,
				cell: ({ row }) => {
					const product = row.original;
					const isCopying = copyingProductId === product.id;
					return (
						<div className="flex justify-end">
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button
											type="button"
											variant="ghost"
											size="icon-sm"
											aria-label={`Actions for ${product.name}`}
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
										onClick={() => onEdit(product)}
									>
										<EditIcon className="size-4" />
										Edit
									</DropdownMenuItem>
									<DropdownMenuItem
										disabled={isCopying}
										onClick={() => onCopy(product)}
									>
										<CopyIcon className="size-4" />
										Copy
									</DropdownMenuItem>
									<DropdownMenuItem
										variant="destructive"
										disabled={isCopying}
										onClick={() => onDelete(product)}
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
		[copyingProductId, onEdit, onCopy, onDelete],
	);

	return (
		<DataTable
			columns={columns}
			data={items}
			getRowId={(row) => row.id}
			enableRowSelection
			rowSelection={
				rowSelection && onRowSelectionChange
					? { value: rowSelection, onChange: onRowSelectionChange }
					: undefined
			}
			isLoading={isLoading}
			isFetching={isRefetching}
			search={{
				value: search,
				onChange: onSearchChange,
				placeholder: "Search products...",
			}}
			sorting={{
				value: sorting,
				onChange: onSortingChange,
			}}
			emptyMessage={
				search.trim() ? "No products match your search." : "No products found."
			}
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

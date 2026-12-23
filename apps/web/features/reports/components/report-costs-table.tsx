"use client";

import type { ColumnDef, SortingState } from "@tanstack/react-table";
import {
	formatCents,
	formatCostCentsForInput,
	hasRowFailedSave,
	type ReportCostEditableField,
	type ReportVariantCostDto,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { type ReactNode, useMemo, useSyncExternalStore } from "react";
import {
	DataTable,
	DataTableColumnHeader,
	type DataTableColumnMeta,
} from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import type { CostQueueStore } from "../cost-queue-store";
import { REPORT_COST_STATUS_LABELS } from "../labels";
import { ReportCostCellInput } from "./report-cost-cell-input";

const COST_FIELD_LABELS: Record<ReportCostEditableField, string> = {
	cogs: "COGS",
	prepAndLabel: "Prep & Label",
	channelInbound: "Channel Inbound",
	shippingCost: "Shipping Cost",
	inboundWarehouse: "Inbound Warehouse",
	otherCosts: "Other costs",
};

function CostEditableCell({
	store,
	item,
	rowIndex,
	field,
	isDone,
}: {
	store: CostQueueStore;
	item: ReportVariantCostDto;
	rowIndex: number;
	field: ReportCostEditableField;
	isDone: boolean;
}) {
	const variantId = item.variantId;
	const fallbackCents = item[field];
	const fallbackDraft = formatCostCentsForInput(fallbackCents);

	const draft = useSyncExternalStore(
		store.subscribe,
		() => store.getRow(variantId)?.drafts[field] ?? fallbackDraft,
		() => fallbackDraft,
	);
	const savedCents = useSyncExternalStore(
		store.subscribe,
		() => store.getRow(variantId)?.saved[field] ?? fallbackCents,
		() => fallbackCents,
	);
	const isSaving = useSyncExternalStore(
		store.subscribe,
		() => store.getRow(variantId)?.saving[field] ?? false,
		() => false,
	);
	const errorMessage = useSyncExternalStore(
		store.subscribe,
		() => {
			const row = store.getRow(variantId);
			return row?.validationErrors[field] ?? row?.saveErrors[field];
		},
		() => undefined,
	);

	const variantLabel = item.variantName
		? `${item.productName} ${item.variantName}`
		: item.productName;

	return (
		<div className="flex justify-end">
			<ReportCostCellInput
				value={draft}
				savedCents={savedCents}
				ariaLabel={`${COST_FIELD_LABELS[field]} for ${variantLabel}`}
				rowIndex={rowIndex}
				field={field}
				disabled={isDone}
				isSaving={isSaving}
				errorMessage={errorMessage}
				onChange={(nextVal) => store.changeField(variantId, field, nextVal)}
				onCommit={(cents) => store.commitField(variantId, field, cents)}
				onRevert={() => store.revertField(variantId, field)}
				onValidationError={(msg) =>
					store.setValidationError(variantId, field, msg)
				}
			/>
		</div>
	);
}

function CostComputedCell({
	store,
	item,
	metric,
	bold = false,
}: {
	store: CostQueueStore;
	item: ReportVariantCostDto;
	metric: "sellerFeeCents" | "unitTotalCostCents";
	bold?: boolean;
}) {
	const cents = useSyncExternalStore(
		store.subscribe,
		() =>
			metric === "unitTotalCostCents"
				? store.getEffectiveUnitTotalCostCents(
						item.variantId,
						item.unitTotalCostCents,
					)
				: (store.getRow(item.variantId)?.sellerFeeCents ?? item.sellerFeeCents),
		() => item[metric],
	);

	return (
		<span
			className={cn(
				"block text-right whitespace-nowrap tabular-nums",
				bold ? "font-medium text-foreground" : "text-muted-foreground",
			)}
		>
			{formatCents(cents)}
		</span>
	);
}

function CostStatusCell({
	store,
	item,
}: {
	store: CostQueueStore;
	item: ReportVariantCostDto;
}) {
	const hasFailed = useSyncExternalStore(
		store.subscribe,
		() => {
			const row = store.getRow(item.variantId);
			return row ? hasRowFailedSave(row) : false;
		},
		() => false,
	);
	const cogsMissing = useSyncExternalStore(
		store.subscribe,
		() => store.getEffectiveCogsMissing(item.variantId, item.cogsMissing),
		() => item.cogsMissing,
	);

	if (hasFailed) {
		return (
			<Button
				type="button"
				variant="destructive"
				size="xs"
				aria-label={`Retry failed cost save for ${item.productName}`}
				onClick={() => store.retryRow(item.variantId)}
			>
				Error - Retry
			</Button>
		);
	}

	return cogsMissing ? (
		<StatusBadge
			status="MISSING"
			label={REPORT_COST_STATUS_LABELS.MISSING}
			tone="warning"
		/>
	) : (
		<StatusBadge
			status="OK"
			label={REPORT_COST_STATUS_LABELS.OK}
			tone="success"
		/>
	);
}

interface ReportCostsTableProps {
	items: ReportVariantCostDto[];
	store: CostQueueStore;
	total: number;
	page: number;
	pageSize: number;
	search: string;
	sorting: SortingState;
	isDone: boolean;
	isLoading: boolean;
	isRefetching: boolean;
	toolbarRight?: ReactNode;
	emptySlot?: ReactNode;
	onSearchChange: (nextSearch: string) => void;
	onSortingChange: (nextSorting: SortingState) => void;
	onPageChange: (nextPage: number) => void;
	onPageSizeChange: (nextPageSize: number) => void;
}

export function ReportCostsTable({
	items,
	store,
	total,
	page,
	pageSize,
	search,
	sorting,
	isDone,
	isLoading,
	isRefetching,
	toolbarRight,
	emptySlot,
	onSearchChange,
	onSortingChange,
	onPageChange,
	onPageSizeChange,
}: ReportCostsTableProps) {
	const pageCount = Math.max(1, Math.ceil(total / pageSize));

	const columns = useMemo<ColumnDef<ReportVariantCostDto, unknown>[]>(() => {
		const buildEditableColumn = (
			field: ReportCostEditableField,
		): ColumnDef<ReportVariantCostDto, unknown> => ({
			id: field,
			header: () => (
				<span className="block text-right">{COST_FIELD_LABELS[field]}</span>
			),
			enableSorting: false,
			cell: ({ row }) => (
				<CostEditableCell
					store={store}
					item={row.original}
					rowIndex={row.index}
					field={field}
					isDone={isDone}
				/>
			),
		});

		return [
			{
				id: "productName",
				accessorKey: "productName",
				meta: { sticky: "left" } satisfies DataTableColumnMeta,
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="Product" />
				),
				cell: ({ row }) => {
					const { productName, variantName } = row.original;
					const tooltipText = variantName
						? `${productName} (${variantName})`
						: productName;

					return (
						<Tooltip>
							<TooltipTrigger
								render={
									<div className="flex max-w-[240px] flex-col">
										<span className="truncate font-medium text-foreground">
											{productName}
										</span>
										{variantName ? (
											<span className="truncate text-xs text-muted-foreground">
												{variantName}
											</span>
										) : null}
									</div>
								}
							/>
							<TooltipContent className="max-w-xs wrap-break-word">
								{tooltipText}
							</TooltipContent>
						</Tooltip>
					);
				},
			},
			{
				id: "sku",
				accessorKey: "sku",
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title="SKU" />
				),
				cell: ({ row }) => (
					<span className="whitespace-nowrap font-mono text-xs text-muted-foreground">
						{row.original.sku}
					</span>
				),
			},
			{
				id: "units",
				accessorKey: "units",
				header: ({ column }) => (
					<div className="flex justify-end">
						<DataTableColumnHeader column={column} title="Units" />
					</div>
				),
				cell: ({ row }) => {
					const units = row.original.units;
					return (
						<span
							className={cn(
								"block text-right whitespace-nowrap tabular-nums",
								units < 0 ? "text-destructive" : "text-foreground",
							)}
						>
							{units.toLocaleString()}
						</span>
					);
				},
			},
			{
				id: "salesPriceCents",
				header: () => <span className="block text-right">Selling price</span>,
				enableSorting: false,
				cell: ({ row }) => (
					<span className="block text-right whitespace-nowrap text-muted-foreground tabular-nums">
						{formatCents(row.original.salesPriceCents)}
					</span>
				),
			},
			buildEditableColumn("cogs"),
			buildEditableColumn("prepAndLabel"),
			buildEditableColumn("channelInbound"),
			buildEditableColumn("shippingCost"),
			buildEditableColumn("inboundWarehouse"),
			buildEditableColumn("otherCosts"),
			{
				id: "sellerFeeCents",
				header: () => <span className="block text-right">Seller fee</span>,
				enableSorting: false,
				cell: ({ row }) => (
					<CostComputedCell
						store={store}
						item={row.original}
						metric="sellerFeeCents"
					/>
				),
			},
			{
				id: "unitTotalCostCents",
				header: () => <span className="block text-right">Total cost</span>,
				enableSorting: false,
				cell: ({ row }) => (
					<CostComputedCell
						store={store}
						item={row.original}
						metric="unitTotalCostCents"
						bold
					/>
				),
			},
			{
				id: "status",
				meta: { sticky: "right" } satisfies DataTableColumnMeta,
				header: () => <span>Status</span>,
				enableSorting: false,
				cell: ({ row }) => <CostStatusCell store={store} item={row.original} />,
			},
		];
	}, [isDone, store]);

	return (
		<DataTable
			columns={columns}
			data={items}
			getRowId={(row) => row.variantId}
			isLoading={isLoading}
			isFetching={isRefetching}
			search={{
				value: search,
				onChange: onSearchChange,
				placeholder: "Search product, variant or SKU",
			}}
			toolbarRight={toolbarRight}
			sorting={{
				value: sorting,
				onChange: onSortingChange,
			}}
			emptyMessage="No variant costs found."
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

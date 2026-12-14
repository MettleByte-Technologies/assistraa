"use client";

import { FilterIcon } from "@assistra/icons";
import { FULFILLMENT_TYPES, type FulfillmentType } from "@workspace/shared";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
} from "@workspace/ui/components/combobox";
import { Label } from "@workspace/ui/components/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@workspace/ui/components/popover";
import { useEffect, useState } from "react";
import { NavTabs, type NavTabValueItem } from "@/components/nav-tabs";
import { useBrandsSearchQuery } from "@/features/catalog/hooks";
import { useProductSkusSearchQuery } from "../hooks";
import { FULFILLMENT_LABELS } from "../labels";

export interface ProductFilterValues {
	brandId?: string;
	sku?: string;
	fulfillment?: FulfillmentType;
}

type FulfillmentTabValue = "ALL" | FulfillmentType;

const FULFILLMENT_TAB_OPTIONS: ReadonlyArray<
	NavTabValueItem<FulfillmentTabValue>
> = [
	{ value: "ALL", label: "All" },
	...FULFILLMENT_TYPES.map((type) => ({
		value: type,
		label: FULFILLMENT_LABELS[type],
	})),
];

interface ProductFilterPopoverProps {
	workspaceId: string | null;
	applied: ProductFilterValues;
	onApply: (next: ProductFilterValues) => void;
	onClear: () => void;
}

export function ProductFilterPopover({
	workspaceId,
	applied,
	onApply,
	onClear,
}: ProductFilterPopoverProps) {
	const [open, setOpen] = useState(false);

	const [draftBrandId, setDraftBrandId] = useState<string | undefined>(
		applied.brandId,
	);
	const [brandSearch, setBrandSearch] = useState("");
	const [draftSku, setDraftSku] = useState<string | undefined>(applied.sku);
	const [skuSearch, setSkuSearch] = useState("");
	const [draftFulfillment, setDraftFulfillment] = useState<
		FulfillmentType | undefined
	>(applied.fulfillment);

	const { data: brands = [] } = useBrandsSearchQuery(workspaceId, brandSearch, {
		enabled: open,
	});
	const { data: skus = [] } = useProductSkusSearchQuery(
		workspaceId,
		skuSearch,
		{ enabled: open },
	);

	// Sync draft when popover opens
	useEffect(() => {
		if (!open) return;
		setDraftBrandId(applied.brandId);
		setDraftSku(applied.sku);
		setDraftFulfillment(applied.fulfillment);
		setBrandSearch("");
		setSkuSearch(applied.sku ?? "");
	}, [open, applied.brandId, applied.sku, applied.fulfillment]);

	const activeCount =
		(applied.brandId ? 1 : 0) +
		(applied.sku ? 1 : 0) +
		(applied.fulfillment ? 1 : 0);

	const selectedBrand = brands.find((b) => b.id === draftBrandId) ?? null;

	const handleApply = () => {
		onApply({
			brandId: draftBrandId,
			sku: draftSku,
			fulfillment: draftFulfillment,
		});
		setOpen(false);
	};

	const handleClear = () => {
		setDraftBrandId(undefined);
		setDraftSku(undefined);
		setDraftFulfillment(undefined);
		setBrandSearch("");
		setSkuSearch("");
		onClear();
		setOpen(false);
	};

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<Button type="button" variant="outline" className="gap-2">
						<FilterIcon className="size-4" />
						<span>Filter</span>
						{activeCount > 0 ? (
							<Badge
								variant="secondary"
								className="h-5 min-w-5 rounded-full px-1.5 text-[11px] tabular-nums"
							>
								{activeCount}
							</Badge>
						) : null}
					</Button>
				}
			/>
			<PopoverContent align="end" className="w-80 p-4">
				<div className="flex flex-col gap-4">
					<div className="flex flex-col gap-1.5">
						<Label>Brand</Label>
						<Combobox
							value={selectedBrand?.id ?? null}
							onValueChange={(val) => {
								setDraftBrandId(
									typeof val === "string" && val ? val : undefined,
								);
							}}
							inputValue={brandSearch}
							onInputValueChange={(val) => setBrandSearch(val)}
							itemToStringLabel={(id) =>
								brands.find((b) => b.id === id)?.name ?? String(id ?? "")
							}
						>
							<ComboboxInput
								placeholder="Search brand…"
								showClear={Boolean(draftBrandId || brandSearch)}
								className="w-full"
							/>
							<ComboboxContent>
								<ComboboxEmpty>No brands found.</ComboboxEmpty>
								<ComboboxList>
									{brands.map((brand) => (
										<ComboboxItem key={brand.id} value={brand.id}>
											{brand.name}
										</ComboboxItem>
									))}
								</ComboboxList>
							</ComboboxContent>
						</Combobox>
					</div>

					<div className="flex flex-col gap-1.5">
						<Label>SKU</Label>
						<Combobox
							value={draftSku ?? null}
							onValueChange={(val) => {
								setDraftSku(typeof val === "string" && val ? val : undefined);
							}}
							inputValue={skuSearch}
							onInputValueChange={(val) => setSkuSearch(val)}
						>
							<ComboboxInput
								placeholder="Search SKU…"
								showClear={Boolean(draftSku || skuSearch)}
								className="w-full"
							/>
							<ComboboxContent>
								<ComboboxEmpty>No SKUs found.</ComboboxEmpty>
								<ComboboxList>
									{skus.map((item) => (
										<ComboboxItem key={item.sku} value={item.sku}>
											{item.sku}
										</ComboboxItem>
									))}
								</ComboboxList>
							</ComboboxContent>
						</Combobox>
					</div>

					<div className="flex flex-col gap-1.5">
						<Label>Fulfillment</Label>
						<NavTabs
							items={FULFILLMENT_TAB_OPTIONS}
							value={draftFulfillment ?? "ALL"}
							onValueChange={(val) => {
								setDraftFulfillment(val === "ALL" ? undefined : val);
							}}
							ariaLabel="Fulfillment filter"
							layoutId="products-filter-fulfillment-tabs"
							fullWidth
						/>
					</div>

					<div className="flex items-center justify-end gap-2 pt-1">
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={handleClear}
						>
							Clear
						</Button>
						<Button type="button" size="sm" onClick={handleApply}>
							Apply
						</Button>
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}

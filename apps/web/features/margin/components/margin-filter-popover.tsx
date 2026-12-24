"use client";

import { FilterIcon } from "@assistra/icons";
import {
	formatCostCentsForInput,
	formatCostInputOnBlur,
	parseCostInput,
} from "@workspace/shared";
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
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@workspace/ui/components/popover";
import { useEffect, useRef, useState } from "react";
import { useBrandsSearchQuery } from "@/features/catalog/hooks";
import { useProductSkusSearchQuery } from "@/features/products/hooks";
import { handleLiveMoneyChange } from "@/lib/money-input";

export interface MarginFilterValues {
	brandId?: string;
	asin?: string;
	productName?: string;
	sku?: string;
	cogs?: number;
}

interface MarginFilterPopoverProps {
	workspaceId: string | null;
	applied: MarginFilterValues;
	onApply: (next: MarginFilterValues) => void;
	onClear: () => void;
}

export function MarginFilterPopover({
	workspaceId,
	applied,
	onApply,
	onClear,
}: MarginFilterPopoverProps) {
	const [open, setOpen] = useState(false);

	const [draftBrandId, setDraftBrandId] = useState<string | undefined>(
		applied.brandId,
	);
	const [brandInput, setBrandInput] = useState("");
	const [brandQuery, setBrandQuery] = useState("");
	const shouldSyncBrandInputRef = useRef(false);

	const [draftSku, setDraftSku] = useState<string | undefined>(applied.sku);
	const [skuInput, setSkuInput] = useState("");
	const [skuQuery, setSkuQuery] = useState("");

	const [asinInput, setAsinInput] = useState(applied.asin ?? "");
	const [productInput, setProductInput] = useState(applied.productName ?? "");
	const [cogsInput, setCogsInput] = useState(
		applied.cogs !== undefined ? formatCostCentsForInput(applied.cogs) : "",
	);
	const [cogsError, setCogsError] = useState<string | null>(null);

	const { data: brands = [] } = useBrandsSearchQuery(workspaceId, brandQuery, {
		enabled: open,
	});
	const { data: skus = [] } = useProductSkusSearchQuery(workspaceId, skuQuery, {
		enabled: open,
	});

	useEffect(() => {
		if (!open) return;
		setDraftBrandId(applied.brandId);
		setDraftSku(applied.sku);
		setAsinInput(applied.asin ?? "");
		setProductInput(applied.productName ?? "");
		setCogsInput(
			applied.cogs !== undefined ? formatCostCentsForInput(applied.cogs) : "",
		);
		setCogsError(null);
		setBrandQuery("");
		setSkuQuery("");
		setBrandInput("");
		shouldSyncBrandInputRef.current = Boolean(applied.brandId);
		setSkuInput(applied.sku ?? "");
	}, [
		open,
		applied.brandId,
		applied.sku,
		applied.asin,
		applied.productName,
		applied.cogs,
	]);

	useEffect(() => {
		if (!open || !shouldSyncBrandInputRef.current || !draftBrandId) return;
		const match = brands.find((b) => b.id === draftBrandId);
		if (match) {
			setBrandInput(match.name);
			shouldSyncBrandInputRef.current = false;
		}
	}, [open, draftBrandId, brands]);

	const activeCount =
		(applied.brandId ? 1 : 0) +
		(applied.asin ? 1 : 0) +
		(applied.productName ? 1 : 0) +
		(applied.sku ? 1 : 0) +
		(applied.cogs !== undefined ? 1 : 0);

	const selectedBrand = brands.find((b) => b.id === draftBrandId) ?? null;
	const brandIds = brands.map((b) => b.id);
	const skuValues = skus.map((s) => s.sku);

	const handleApply = () => {
		let cogs: number | undefined;
		if (cogsInput.trim()) {
			try {
				cogs = parseCostInput(cogsInput);
			} catch {
				setCogsError("Enter a valid amount.");
				return;
			}
		}

		onApply({
			brandId: draftBrandId,
			asin: asinInput.trim() || undefined,
			productName: productInput.trim() || undefined,
			sku: draftSku,
			cogs,
		});
		setOpen(false);
	};

	const handleClear = () => {
		setDraftBrandId(undefined);
		setDraftSku(undefined);
		setAsinInput("");
		setProductInput("");
		setCogsInput("");
		setCogsError(null);
		setBrandInput("");
		setBrandQuery("");
		setSkuInput("");
		setSkuQuery("");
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
							items={brandIds}
							filter={null}
							value={selectedBrand?.id ?? null}
							onOpenChange={(isOpen) => {
								if (isOpen) setBrandQuery("");
							}}
							onValueChange={(val) => {
								setDraftBrandId(
									typeof val === "string" && val ? val : undefined,
								);
							}}
							inputValue={brandInput}
							onInputValueChange={(val, details) => {
								shouldSyncBrandInputRef.current = false;
								setBrandInput(val);
								if (details.reason !== "item-press") {
									setBrandQuery(val);
								}
							}}
							itemToStringLabel={(id) =>
								brands.find((b) => b.id === id)?.name ?? String(id ?? "")
							}
						>
							<ComboboxInput
								placeholder="Search brand…"
								showClear={Boolean(draftBrandId || brandInput)}
								className="w-full"
							/>
							<ComboboxContent>
								<ComboboxEmpty>No brands found.</ComboboxEmpty>
								<ComboboxList>
									{(brandId: string) => {
										const brand = brands.find((b) => b.id === brandId);
										if (!brand) return null;
										return (
											<ComboboxItem key={brand.id} value={brand.id}>
												{brand.name}
											</ComboboxItem>
										);
									}}
								</ComboboxList>
							</ComboboxContent>
						</Combobox>
					</div>

					<div className="flex flex-col gap-1.5">
						<Label htmlFor="margin-filter-asin">ASIN</Label>
						<Input
							id="margin-filter-asin"
							value={asinInput}
							onChange={(e) => setAsinInput(e.target.value)}
							placeholder="Search ASIN…"
						/>
					</div>

					<div className="flex flex-col gap-1.5">
						<Label htmlFor="margin-filter-product">Product</Label>
						<Input
							id="margin-filter-product"
							value={productInput}
							onChange={(e) => setProductInput(e.target.value)}
							placeholder="Search product…"
						/>
					</div>

					<div className="flex flex-col gap-1.5">
						<Label>SKU</Label>
						<Combobox
							items={skuValues}
							filter={null}
							value={draftSku ?? null}
							onOpenChange={(isOpen) => {
								if (isOpen) setSkuQuery("");
							}}
							onValueChange={(val) => {
								setDraftSku(typeof val === "string" && val ? val : undefined);
							}}
							inputValue={skuInput}
							onInputValueChange={(val, details) => {
								setSkuInput(val);
								if (details.reason !== "item-press") {
									setSkuQuery(val);
								}
							}}
						>
							<ComboboxInput
								placeholder="Search SKU…"
								showClear={Boolean(draftSku || skuInput)}
								className="w-full"
							/>
							<ComboboxContent>
								<ComboboxEmpty>No SKUs found.</ComboboxEmpty>
								<ComboboxList>
									{(sku: string) => (
										<ComboboxItem key={sku} value={sku}>
											{sku}
										</ComboboxItem>
									)}
								</ComboboxList>
							</ComboboxContent>
						</Combobox>
					</div>

					<div className="flex flex-col gap-1.5">
						<Label htmlFor="margin-filter-cogs">COGS</Label>
						<Input
							id="margin-filter-cogs"
							inputMode="decimal"
							value={cogsInput}
							onChange={(e) => {
								handleLiveMoneyChange(e, (formatted) => {
									setCogsInput(formatted);
									setCogsError(null);
								});
							}}
							onBlur={() => {
								const formatted = formatCostInputOnBlur(cogsInput);
								if (formatted !== null) {
									setCogsInput(formatted);
								}
							}}
							placeholder="Exact amount, e.g. 12.50"
							aria-invalid={Boolean(cogsError)}
						/>
						{cogsError ? (
							<p className="text-xs text-destructive">{cogsError}</p>
						) : null}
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

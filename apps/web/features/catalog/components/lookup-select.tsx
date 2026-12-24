"use client";

import { RefreshIcon } from "@assistra/icons";
import {
	IconCheck,
	IconChevronDown,
	IconLoader2,
	IconPlus,
	IconSearch,
	IconX,
} from "@tabler/icons-react";
import {
	createLookupSchema,
	isReservedUnassignedLookupName,
	type LookupItem,
	normalizeLookupName,
	UNASSIGNED_LOOKUP_NAME,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@workspace/ui/components/popover";
import { toast } from "@workspace/ui/components/toast";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { toApiError } from "@/lib/axios";
import {
	useBrandsSearchQuery,
	useCreateBrandMutation,
	useCreateProductCategoryMutation,
	useCreateVariantTypeMutation,
	useProductCategoriesSearchQuery,
	useVariantTypesSearchQuery,
} from "../hooks";

export type LookupKind = "brand" | "product-category" | "variant-type";

interface LookupSelectProps {
	id?: string;
	workspaceId: string | null;
	kind: LookupKind;
	value: string;
	selectedLabel?: string;
	placeholder?: string;
	disabled?: boolean;
	"aria-invalid"?: boolean;
	onChange: (id: string, item?: LookupItem) => void;
}

const KIND_COPY: Record<
	LookupKind,
	{ searchPlaceholder: string; groupLabel: string; addLabel: string }
> = {
	brand: {
		searchPlaceholder: "Search brands",
		groupLabel: "ALL BRANDS",
		addLabel: "Add new brand",
	},
	"product-category": {
		searchPlaceholder: "Search categories",
		groupLabel: "ALL CATEGORIES",
		addLabel: "Add new category",
	},
	"variant-type": {
		searchPlaceholder: "Search variant types",
		groupLabel: "ALL VARIANT TYPES",
		addLabel: "Add new variant type",
	},
};

function extractConflictLookup(
	details: Record<string, unknown> | undefined,
): LookupItem | null {
	if (
		details &&
		typeof details.id === "string" &&
		typeof details.name === "string"
	) {
		return { id: details.id, name: details.name };
	}
	return null;
}

function useLookupByKind(
	kind: LookupKind,
	workspaceId: string | null,
	search: string,
	enabled: boolean,
) {
	const brandQuery = useBrandsSearchQuery(workspaceId, search, {
		enabled: enabled && kind === "brand",
	});
	const categoryQuery = useProductCategoriesSearchQuery(workspaceId, search, {
		enabled: enabled && kind === "product-category",
	});
	const variantTypeQuery = useVariantTypesSearchQuery(workspaceId, search, {
		enabled: enabled && kind === "variant-type",
	});

	const createBrand = useCreateBrandMutation(workspaceId ?? "");
	const createCategory = useCreateProductCategoryMutation(workspaceId ?? "");
	const createVariantType = useCreateVariantTypeMutation(workspaceId ?? "");

	if (kind === "brand") {
		return { query: brandQuery, createMutation: createBrand };
	}
	if (kind === "product-category") {
		return { query: categoryQuery, createMutation: createCategory };
	}
	return { query: variantTypeQuery, createMutation: createVariantType };
}

export function LookupSelect({
	id,
	workspaceId,
	kind,
	value,
	selectedLabel,
	placeholder = "Select or add…",
	disabled = false,
	"aria-invalid": ariaInvalid,
	onChange,
}: LookupSelectProps) {
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const [isAdding, setIsAdding] = useState(false);
	const [draftName, setDraftName] = useState("");
	const [addError, setAddError] = useState<string | null>(null);
	const [activeIndex, setActiveIndex] = useState(-1);

	const triggerRef = useRef<HTMLButtonElement>(null);
	const searchInputRef = useRef<HTMLInputElement>(null);
	const addTriggerRef = useRef<HTMLButtonElement>(null);
	const addInputRef = useRef<HTMLInputElement>(null);

	const copy = KIND_COPY[kind];

	const { query, createMutation } = useLookupByKind(
		kind,
		workspaceId,
		search,
		open,
	);
	const items = useMemo(
		() =>
			(query.data ?? []).filter(
				(item) => !isReservedUnassignedLookupName(item.name),
			),
		[query.data],
	);

	const itemsById = useMemo(() => {
		const map = new Map<string, LookupItem>();
		for (const item of items) {
			map.set(item.id, item);
		}
		if (value && selectedLabel && !map.has(value)) {
			map.set(value, { id: value, name: selectedLabel });
		}
		return map;
	}, [items, value, selectedLabel]);

	const displayLabel = value
		? (itemsById.get(value)?.name ?? selectedLabel ?? "")
		: "";

	useEffect(() => {
		if (open && !isAdding) {
			requestAnimationFrame(() => {
				searchInputRef.current?.focus();
			});
		}
	}, [open, isAdding]);

	useEffect(() => {
		if (open && isAdding) {
			requestAnimationFrame(() => {
				addInputRef.current?.focus();
			});
		}
	}, [open, isAdding]);

	const normalizedTyped = normalizeLookupName(search);
	const isReservedSearch = isReservedUnassignedLookupName(normalizedTyped);

	const resetAndClose = () => {
		setSearch("");
		setDraftName("");
		setIsAdding(false);
		setAddError(null);
		setActiveIndex(-1);
		setOpen(false);
		requestAnimationFrame(() => {
			triggerRef.current?.focus();
		});
	};

	const handleSelectItem = (item: LookupItem) => {
		onChange(item.id, item);
		resetAndClose();
	};

	const startInlineAdd = () => {
		setDraftName(isReservedSearch ? "" : normalizedTyped);
		setAddError(null);
		setIsAdding(true);
	};

	const cancelInlineAdd = () => {
		setIsAdding(false);
		setDraftName("");
		setAddError(null);
		requestAnimationFrame(() => {
			searchInputRef.current?.focus();
		});
	};

	const handleConfirmAdd = async () => {
		if (!workspaceId || createMutation.isPending) return;
		const parsed = createLookupSchema.safeParse({ name: draftName });
		if (!parsed.success) {
			setAddError(
				isReservedUnassignedLookupName(draftName)
					? `"${UNASSIGNED_LOOKUP_NAME}" is reserved and cannot be added.`
					: "Enter a name between 1 and 100 characters.",
			);
			addInputRef.current?.focus();
			return;
		}
		setAddError(null);
		try {
			const created = await createMutation.mutateAsync(parsed.data);
			onChange(created.id, created);
			resetAndClose();
		} catch (err) {
			const apiError = toApiError(err);
			if (apiError.status === 409) {
				const existing = extractConflictLookup(apiError.details);
				if (existing && !isReservedUnassignedLookupName(existing.name)) {
					toast.add({
						title: `"${existing.name}" already exists and was selected.`,
						type: "info",
					});
					onChange(existing.id, existing);
					resetAndClose();
					return;
				}
			}
			setAddError("Could not save. Please try again.");
			addInputRef.current?.focus();
		}
	};

	const handleOpenChange = (nextOpen: boolean) => {
		setOpen(nextOpen);
		if (!nextOpen) {
			setSearch("");
			setDraftName("");
			setIsAdding(false);
			setAddError(null);
			setActiveIndex(-1);
		}
	};

	return (
		<Popover open={open} onOpenChange={handleOpenChange}>
			<PopoverTrigger
				render={
					<button
						ref={triggerRef}
						id={id}
						type="button"
						role="combobox"
						aria-expanded={open}
						aria-haspopup="listbox"
						aria-invalid={ariaInvalid}
						disabled={disabled || !workspaceId}
						className={cn(
							"flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-input/30 px-3 py-2 text-left text-sm transition-[color,background-color,border-color,box-shadow] duration-150 ease-out outline-none hover:border-primary/40 hover:bg-input/40 focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted/40 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 focus-visible:aria-invalid:border-destructive focus-visible:aria-invalid:ring-destructive/25 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
							open && "border-primary bg-input/40 ring-[3px] ring-primary/20",
						)}
					/>
				}
			>
				<span
					className={cn(
						"truncate",
						displayLabel ? "text-foreground" : "text-muted-foreground",
					)}
				>
					{displayLabel || placeholder}
				</span>
				<IconChevronDown
					className={cn(
						"size-4 shrink-0 text-muted-foreground transition-transform",
						open && "rotate-180",
					)}
				/>
			</PopoverTrigger>

			<PopoverContent
				align="start"
				sideOffset={6}
				className="w-(--anchor-width) min-w-[260px] gap-0 overflow-hidden rounded-xl p-0"
			>
				<div className="p-2.5 pb-2">
					<div className="relative flex items-center">
						<IconSearch className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
						<Input
							ref={searchInputRef}
							value={search}
							onChange={(e) => {
								setSearch(e.target.value);
								setActiveIndex(-1);
							}}
							onKeyDown={(e) => {
								if (e.key === "ArrowDown") {
									e.preventDefault();
									if (items.length === 0) {
										addTriggerRef.current?.focus();
									} else if (activeIndex < items.length - 1) {
										setActiveIndex((prev) => prev + 1);
									} else {
										setActiveIndex(-1);
										addTriggerRef.current?.focus();
									}
								} else if (e.key === "ArrowUp") {
									e.preventDefault();
									setActiveIndex((prev) => (prev > 0 ? prev - 1 : -1));
								} else if (e.key === "Enter" && activeIndex >= 0) {
									e.preventDefault();
									const target = items[activeIndex];
									if (target) handleSelectItem(target);
								} else if (e.key === "Escape") {
									e.preventDefault();
									e.stopPropagation();
									resetAndClose();
								}
							}}
							placeholder={copy.searchPlaceholder}
							aria-label={copy.searchPlaceholder}
							className="h-9 pl-8 text-sm"
						/>
					</div>
				</div>

				<div className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
					{copy.groupLabel}
				</div>

				{query.isLoading ? (
					<div className="flex items-center gap-2 px-3 py-3 text-xs text-muted-foreground">
						<IconLoader2 className="size-3.5 animate-spin" />
						<span>Loading…</span>
					</div>
				) : query.isError ? (
					<div className="flex items-center justify-between gap-2 px-3 py-3 text-xs text-destructive">
						<span>Could not load options.</span>
						<Button
							type="button"
							variant="ghost"
							size="xs"
							onClick={() => void query.refetch()}
						>
							<RefreshIcon className="size-3.5" />
							Retry
						</Button>
					</div>
				) : items.length === 0 ? (
					<p className="px-3 py-3 text-xs text-muted-foreground">
						{normalizedTyped ? "No results found." : "No items yet."}
					</p>
				) : (
					<div
						role="listbox"
						aria-label={copy.groupLabel}
						className="flex max-h-56 flex-col gap-0.5 overflow-y-auto px-2 pb-2"
					>
						{items.map((item, idx) => {
							const isSelected = item.id === value;
							const isHighlighted = idx === activeIndex;
							const initial = item.name.trim().charAt(0).toUpperCase() || "?";
							return (
								<button
									key={item.id}
									type="button"
									role="option"
									aria-selected={isSelected}
									onClick={() => handleSelectItem(item)}
									onMouseEnter={() => setActiveIndex(idx)}
									className={cn(
										"flex w-full items-center justify-between gap-2.5 rounded-lg px-2 py-2 text-left text-sm transition-colors",
										isSelected || isHighlighted
											? "bg-primary/10 text-foreground"
											: "text-foreground hover:bg-muted/60",
									)}
								>
									<span className="flex min-w-0 items-center gap-2.5">
										<span
											className={cn(
												"flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold",
												isSelected
													? "bg-primary/15 text-primary"
													: "bg-muted text-muted-foreground",
											)}
										>
											{initial}
										</span>
										<span className="truncate font-medium">{item.name}</span>
									</span>
									{isSelected ? (
										<IconCheck className="size-4 shrink-0 text-primary" />
									) : null}
								</button>
							);
						})}
					</div>
				)}

				<div className="border-t border-border p-2">
					{isAdding ? (
						<div className="flex flex-col gap-1.5">
							<div className="flex items-center gap-1.5">
								<Input
									ref={addInputRef}
									value={draftName}
									onChange={(e) => setDraftName(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											e.preventDefault();
											e.stopPropagation();
											void handleConfirmAdd();
										} else if (e.key === "Escape") {
											e.preventDefault();
											e.stopPropagation();
											cancelInlineAdd();
										}
									}}
									aria-label="New item name"
									placeholder="Enter new name…"
									disabled={createMutation.isPending}
									aria-invalid={Boolean(addError)}
									className="h-8 text-sm"
								/>
								<Button
									type="button"
									size="icon-sm"
									variant="default"
									aria-label="Save new item"
									disabled={createMutation.isPending}
									onClick={() => void handleConfirmAdd()}
								>
									{createMutation.isPending ? (
										<IconLoader2 className="size-4 animate-spin" />
									) : (
										<IconCheck className="size-4" />
									)}
								</Button>
								<Button
									type="button"
									size="icon-sm"
									variant="ghost"
									aria-label="Cancel adding item"
									disabled={createMutation.isPending}
									onClick={cancelInlineAdd}
								>
									<IconX className="size-4" />
								</Button>
							</div>
							{addError ? (
								<p className="px-1 text-xs text-destructive">{addError}</p>
							) : null}
						</div>
					) : (
						<button
							ref={addTriggerRef}
							type="button"
							onClick={startInlineAdd}
							onKeyDown={(e) => {
								if (e.key === "ArrowUp") {
									e.preventDefault();
									if (items.length > 0) {
										setActiveIndex(items.length - 1);
									}
									searchInputRef.current?.focus();
								} else if (e.key === "Escape") {
									e.preventDefault();
									e.stopPropagation();
									resetAndClose();
								} else if (e.key === "Enter") {
									e.preventDefault();
									startInlineAdd();
								}
							}}
							className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:outline-none"
						>
							<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
								<IconPlus className="size-3.5" />
							</span>
							<span className="truncate">
								{normalizedTyped && !isReservedSearch
									? `${copy.addLabel}: "${normalizedTyped}"`
									: copy.addLabel}
							</span>
						</button>
					)}
				</div>
			</PopoverContent>
		</Popover>
	);
}

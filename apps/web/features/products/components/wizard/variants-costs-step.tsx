"use client";

import { AddIcon } from "@assistra/icons";
import { calculateVariantCosts, type SalesChannel } from "@workspace/shared";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import {
	createEmptyVariantFormValues,
	type ProductFormValues,
	tryParseOptionalMoneyToCents,
} from "../../form-mapping";
import { VariantCard } from "./variant-card";

interface VariantsAndCostsStepProps {
	workspaceId: string | null;
	expandVariantIndex?: number | null;
}

function VariantTabButton({
	index,
	active,
	hasError,
	onSelect,
}: {
	index: number;
	active: boolean;
	hasError: boolean;
	onSelect: () => void;
}) {
	const { control } = useFormContext<ProductFormValues>();
	const variant = useWatch({ control, name: `variants.${index}` });
	const salesChannel =
		(useWatch({ control, name: "salesChannel" }) as SalesChannel | "") ||
		"AMAZON";

	const toCents = (raw: string | undefined): number => {
		const res = tryParseOptionalMoneyToCents(raw ?? "", 0);
		return res.ok ? res.cents : 0;
	};

	const calculated = calculateVariantCosts({
		channel: salesChannel,
		sellingPrice: toCents(variant?.sellingPrice),
		shippingCharged: toCents(variant?.shippingCharged),
		cogs: toCents(variant?.cogs),
		prepAndLabel: toCents(variant?.prepAndLabel),
		channelInbound: toCents(variant?.channelInbound),
		shippingCost: toCents(variant?.shippingCost),
		inboundWarehouse: toCents(variant?.inboundWarehouse),
		otherCosts: toCents(variant?.otherCosts),
	});

	const marginLabel =
		calculated.marginPercent === null
			? "—"
			: `${calculated.marginPercent.toFixed(1)}%`;

	return (
		<button
			type="button"
			onClick={onSelect}
			aria-pressed={active}
			className={cn(
				"flex min-w-[180px] max-w-[240px] flex-1 items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
				active
					? "border-primary bg-primary/5"
					: "border-border bg-card hover:bg-muted/50",
			)}
		>
			<div className="min-w-0 flex-1">
				<p className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground">
					{hasError ? (
						<span
							className="size-1.5 shrink-0 rounded-full bg-destructive"
							aria-hidden="true"
						/>
					) : null}
					<span className="truncate">
						{variant?.name?.trim() || `Variant #${index + 1}`}
					</span>
				</p>
				<p className="truncate font-mono text-xs text-muted-foreground">
					{variant?.sku?.trim() || "SKU not set"}
				</p>
			</div>
			<Badge
				variant={active ? "primary" : "neutral"}
				className="shrink-0 tabular-nums"
			>
				{marginLabel}
			</Badge>
		</button>
	);
}

export function VariantsAndCostsStep({
	workspaceId,
	expandVariantIndex,
}: VariantsAndCostsStepProps) {
	const {
		control,
		getValues,
		formState: { errors },
	} = useFormContext<ProductFormValues>();

	const { fields, append, insert, remove } = useFieldArray({
		control,
		name: "variants",
		keyName: "rhfKey",
	});

	const [activeIndex, setActiveIndex] = useState(0);
	const [pendingRemoveIndex, setPendingRemoveIndex] = useState<number | null>(
		null,
	);

	const safeActiveIndex = Math.min(activeIndex, Math.max(fields.length - 1, 0));
	const activeField = fields[safeActiveIndex];

	useEffect(() => {
		if (
			expandVariantIndex !== null &&
			expandVariantIndex !== undefined &&
			fields[expandVariantIndex]
		) {
			setActiveIndex(expandVariantIndex);
		}
	}, [expandVariantIndex, fields]);

	useEffect(() => {
		if (!Array.isArray(errors.variants)) return;
		const firstBad = errors.variants.findIndex(Boolean);
		if (firstBad >= 0 && fields[firstBad]) {
			setActiveIndex(firstBad);
		}
	}, [errors.variants, fields]);

	const handleAdd = () => {
		if (fields.length >= 50) return;
		const nextIndex = fields.length;
		append(createEmptyVariantFormValues());
		setActiveIndex(nextIndex);
	};

	const handleDuplicate = (index: number) => {
		if (fields.length >= 50) return;
		const source = getValues(`variants.${index}`);
		if (!source) return;
		insert(index + 1, {
			...source,
			id: undefined,
			sku: source.sku ? `${source.sku}-COPY` : "",
		});
		setActiveIndex(index + 1);
	};

	const handleRemoveClick = (index: number) => {
		if (fields.length <= 1) return;
		const item = getValues(`variants.${index}`);
		if (item?.id) {
			setPendingRemoveIndex(index);
			return;
		}
		remove(index);
		setActiveIndex((prev) => Math.max(0, Math.min(prev, fields.length - 2)));
	};

	const pendingRemoveVariant =
		pendingRemoveIndex !== null
			? getValues(`variants.${pendingRemoveIndex}`)
			: null;

	return (
		<div className="flex flex-col gap-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex flex-col gap-1">
					<div className="flex items-center gap-2">
						<h2 className="text-base font-semibold text-foreground">
							Costs &amp; variants
						</h2>
						<Badge variant="neutral" className="tabular-nums">
							{fields.length} {fields.length === 1 ? "variant" : "variants"}
						</Badge>
					</div>
					<p className="text-xs text-muted-foreground">
						Select a variant tab to edit its SKU, pricing, and fulfillment
						costs.
					</p>
				</div>

				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={fields.length >= 50}
					onClick={handleAdd}
				>
					<AddIcon className="size-4" />
					Add variant
				</Button>
			</div>

			<div className="flex flex-wrap gap-2">
				{fields.map((field, index) => (
					<VariantTabButton
						key={field.rhfKey}
						index={index}
						active={index === safeActiveIndex}
						hasError={Boolean(
							Array.isArray(errors.variants) && errors.variants[index],
						)}
						onSelect={() => setActiveIndex(index)}
					/>
				))}
			</div>

			{activeField ? (
				<VariantCard
					key={activeField.rhfKey}
					index={safeActiveIndex}
					totalCount={fields.length}
					workspaceId={workspaceId}
					onDuplicate={() => handleDuplicate(safeActiveIndex)}
					onRemove={() => handleRemoveClick(safeActiveIndex)}
				/>
			) : null}

			<AlertDialog
				open={pendingRemoveIndex !== null}
				onOpenChange={(open) => {
					if (!open) setPendingRemoveIndex(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							Remove &ldquo;{pendingRemoveVariant?.name || "this variant"}
							&rdquo;?
						</AlertDialogTitle>
						<AlertDialogDescription>
							This variant is already saved. Removing it here will delete it
							from the product when you save changes.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								if (pendingRemoveIndex !== null) {
									remove(pendingRemoveIndex);
									setActiveIndex((prev) =>
										Math.max(0, Math.min(prev, fields.length - 2)),
									);
									setPendingRemoveIndex(null);
								}
							}}
						>
							Remove
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

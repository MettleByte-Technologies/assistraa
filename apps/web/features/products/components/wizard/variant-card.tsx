"use client";

import { CopyIcon, TrashIcon } from "@assistra/icons";
import {
	CHANNEL_FEE_PERCENTS,
	calculateVariantCosts,
	formatCents,
	type SalesChannel,
} from "@workspace/shared";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";
import { Controller, useFormContext, useWatch } from "react-hook-form";
import { LookupSelect } from "@/features/catalog/components/lookup-select";
import {
	type ProductFormValues,
	tryParseOptionalMoneyToCents,
} from "../../form-mapping";
import { SALES_CHANNEL_LABELS } from "../../labels";
import { ImageUpload } from "../image-upload";
import { MoneyInput } from "../money-input";

interface VariantCardProps {
	index: number;
	totalCount: number;
	workspaceId: string | null;
	onDuplicate?: () => void;
	onRemove?: () => void;
}

function formatSignedCents(cents: number): string {
	if (cents < 0) {
		return `-${formatCents(Math.abs(cents))}`;
	}
	return formatCents(cents);
}

function formatMarginPercent(marginPercent: number | null): string {
	if (marginPercent === null) return "-";
	return `${marginPercent.toFixed(2)}%`;
}

export function VariantCard({
	index,
	totalCount,
	workspaceId,
	onDuplicate,
	onRemove,
}: VariantCardProps) {
	const {
		control,
		register,
		setValue,
		formState: { errors },
	} = useFormContext<ProductFormValues>();

	const variant = useWatch({ control, name: `variants.${index}` });
	const salesChannel =
		(useWatch({ control, name: "salesChannel" }) as SalesChannel | "") ||
		"AMAZON";

	const variantErrors = Array.isArray(errors.variants)
		? errors.variants[index]
		: undefined;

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

	const isNegativeMargin = calculated.marginAmount < 0;

	return (
		<div className="rounded-xl border border-border bg-card transition-colors">
			<div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
				<div className="flex min-w-0 items-center gap-2.5">
					<span className="text-sm font-semibold text-foreground">
						{variant?.name?.trim() || `Variant #${index + 1}`}
					</span>
					<Badge variant="neutral" className="tabular-nums">
						Margin {formatMarginPercent(calculated.marginPercent)}
					</Badge>
				</div>

				<div className="flex items-center gap-1">
					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						aria-label={`Duplicate variant ${index + 1}`}
						title="Duplicate variant"
						disabled={!onDuplicate || totalCount >= 50}
						onClick={onDuplicate}
					>
						<CopyIcon className="size-3.5" />
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						aria-label={`Remove variant ${index + 1}`}
						title="Remove variant"
						disabled={!onRemove || totalCount <= 1}
						onClick={onRemove}
					>
						<TrashIcon className="size-3.5" />
					</Button>
				</div>
			</div>

			<div className="flex flex-col gap-6 p-5">
				<div className="flex flex-col gap-5 md:flex-row md:items-start">
					<Field className="w-full shrink-0 md:w-36">
						<FieldLabel htmlFor={`variant-${index}-image`}>Image</FieldLabel>
						<Controller
							control={control}
							name={`variants.${index}.image`}
							render={({ field }) => (
								<ImageUpload
									id={`variant-${index}-image`}
									workspaceId={workspaceId}
									value={field.value}
									onChange={field.onChange}
									compact
								/>
							)}
						/>
					</Field>

					<div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-2">
						<Field data-invalid={Boolean(variantErrors?.variantTypeId)}>
							<FieldLabel htmlFor={`variant-${index}-type`}>
								Variant type <span className="text-destructive">*</span>
							</FieldLabel>
							<Controller
								control={control}
								name={`variants.${index}.variantTypeId`}
								render={({ field }) => (
									<LookupSelect
										id={`variant-${index}-type`}
										workspaceId={workspaceId}
										kind="variant-type"
										value={field.value}
										selectedLabel={variant?.variantTypeName}
										placeholder="Select or add variant type…"
										aria-invalid={Boolean(variantErrors?.variantTypeId)}
										onChange={(id, item) => {
											field.onChange(id);
											field.onBlur();
											setValue(
												`variants.${index}.variantTypeName`,
												item?.name ?? "",
												{ shouldDirty: false },
											);
										}}
									/>
								)}
							/>
							<FieldError errors={[variantErrors?.variantTypeId]} />
						</Field>

						<Field data-invalid={Boolean(variantErrors?.name)}>
							<FieldLabel htmlFor={`variant-${index}-name`}>
								Variant name <span className="text-destructive">*</span>
							</FieldLabel>
							<Input
								id={`variant-${index}-name`}
								placeholder="e.g. Matte Black"
								aria-invalid={Boolean(variantErrors?.name)}
								{...register(`variants.${index}.name`)}
							/>
							<FieldError errors={[variantErrors?.name]} />
						</Field>

						<Field
							data-invalid={Boolean(variantErrors?.sku)}
							className="md:col-span-2"
						>
							<FieldLabel htmlFor={`variant-${index}-sku`}>
								SKU <span className="text-destructive">*</span>
							</FieldLabel>
							<Input
								id={`variant-${index}-sku`}
								placeholder="MOUSE-BLK-01"
								aria-invalid={Boolean(variantErrors?.sku)}
								{...register(`variants.${index}.sku`)}
							/>
							<p className="text-xs text-muted-foreground">
								No spaces allowed.
							</p>
							<FieldError errors={[variantErrors?.sku]} />
						</Field>
					</div>
				</div>

				<div className="flex flex-col gap-3">
					<h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
						Sales costs
					</h4>
					<div className="grid grid-cols-1 gap-4 md:grid-cols-3">
						<Field data-invalid={Boolean(variantErrors?.sellingPrice)}>
							<FieldLabel htmlFor={`variant-${index}-selling-price`}>
								Selling price <span className="text-destructive">*</span>
							</FieldLabel>
							<Controller
								control={control}
								name={`variants.${index}.sellingPrice`}
								render={({ field }) => (
									<MoneyInput
										id={`variant-${index}-selling-price`}
										value={field.value}
										onChange={field.onChange}
										onBlur={field.onBlur}
										required
										error={variantErrors?.sellingPrice?.message}
										aria-invalid={Boolean(variantErrors?.sellingPrice)}
									/>
								)}
							/>
							<FieldError errors={[variantErrors?.sellingPrice]} />
						</Field>

						<Field data-invalid={Boolean(variantErrors?.shippingCharged)}>
							<FieldLabel htmlFor={`variant-${index}-shipping-charged`}>
								Shipping charged
							</FieldLabel>
							<Controller
								control={control}
								name={`variants.${index}.shippingCharged`}
								render={({ field }) => (
									<MoneyInput
										id={`variant-${index}-shipping-charged`}
										value={field.value}
										onChange={field.onChange}
										onBlur={field.onBlur}
										error={variantErrors?.shippingCharged?.message}
										aria-invalid={Boolean(variantErrors?.shippingCharged)}
									/>
								)}
							/>
							<FieldError errors={[variantErrors?.shippingCharged]} />
						</Field>

						<Field data-invalid={Boolean(variantErrors?.mapPrice)}>
							<FieldLabel htmlFor={`variant-${index}-map-price`}>
								MAP price
							</FieldLabel>
							<Controller
								control={control}
								name={`variants.${index}.mapPrice`}
								render={({ field }) => (
									<MoneyInput
										id={`variant-${index}-map-price`}
										value={field.value}
										onChange={field.onChange}
										onBlur={field.onBlur}
										placeholder="Optional"
										error={variantErrors?.mapPrice?.message}
										aria-invalid={Boolean(variantErrors?.mapPrice)}
									/>
								)}
							/>
							<FieldError errors={[variantErrors?.mapPrice]} />
						</Field>
					</div>
				</div>

				<div className="flex flex-col gap-3">
					<h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
						Fulfillment costs
					</h4>
					<div className="grid grid-cols-1 gap-4 md:grid-cols-3">
						<Field data-invalid={Boolean(variantErrors?.otherCosts)}>
							<FieldLabel htmlFor={`variant-${index}-other-costs`}>
								Other costs (misc)
							</FieldLabel>
							<Controller
								control={control}
								name={`variants.${index}.otherCosts`}
								render={({ field }) => (
									<MoneyInput
										id={`variant-${index}-other-costs`}
										value={field.value}
										onChange={field.onChange}
										onBlur={field.onBlur}
										error={variantErrors?.otherCosts?.message}
										aria-invalid={Boolean(variantErrors?.otherCosts)}
									/>
								)}
							/>
							<FieldError errors={[variantErrors?.otherCosts]} />
						</Field>

						<Field data-invalid={Boolean(variantErrors?.cogs)}>
							<FieldLabel htmlFor={`variant-${index}-cogs`}>COGS</FieldLabel>
							<Controller
								control={control}
								name={`variants.${index}.cogs`}
								render={({ field }) => (
									<MoneyInput
										id={`variant-${index}-cogs`}
										value={field.value}
										onChange={field.onChange}
										onBlur={field.onBlur}
										error={variantErrors?.cogs?.message}
										aria-invalid={Boolean(variantErrors?.cogs)}
									/>
								)}
							/>
							<FieldError errors={[variantErrors?.cogs]} />
						</Field>

						<Field data-invalid={Boolean(variantErrors?.inboundWarehouse)}>
							<FieldLabel htmlFor={`variant-${index}-inbound-warehouse`}>
								Inbound warehouse
							</FieldLabel>
							<Controller
								control={control}
								name={`variants.${index}.inboundWarehouse`}
								render={({ field }) => (
									<MoneyInput
										id={`variant-${index}-inbound-warehouse`}
										value={field.value}
										onChange={field.onChange}
										onBlur={field.onBlur}
										error={variantErrors?.inboundWarehouse?.message}
										aria-invalid={Boolean(variantErrors?.inboundWarehouse)}
									/>
								)}
							/>
							<FieldError errors={[variantErrors?.inboundWarehouse]} />
						</Field>

						<Field data-invalid={Boolean(variantErrors?.shippingCost)}>
							<FieldLabel htmlFor={`variant-${index}-shipping-cost`}>
								Shipping cost
							</FieldLabel>
							<Controller
								control={control}
								name={`variants.${index}.shippingCost`}
								render={({ field }) => (
									<MoneyInput
										id={`variant-${index}-shipping-cost`}
										value={field.value}
										onChange={field.onChange}
										onBlur={field.onBlur}
										error={variantErrors?.shippingCost?.message}
										aria-invalid={Boolean(variantErrors?.shippingCost)}
									/>
								)}
							/>
							<FieldError errors={[variantErrors?.shippingCost]} />
						</Field>

						<Field data-invalid={Boolean(variantErrors?.prepAndLabel)}>
							<FieldLabel htmlFor={`variant-${index}-prep-label`}>
								Prep &amp; MCF charge
							</FieldLabel>
							<Controller
								control={control}
								name={`variants.${index}.prepAndLabel`}
								render={({ field }) => (
									<MoneyInput
										id={`variant-${index}-prep-label`}
										value={field.value}
										onChange={field.onChange}
										onBlur={field.onBlur}
										error={variantErrors?.prepAndLabel?.message}
										aria-invalid={Boolean(variantErrors?.prepAndLabel)}
									/>
								)}
							/>
							<FieldError errors={[variantErrors?.prepAndLabel]} />
						</Field>

						<Field data-invalid={Boolean(variantErrors?.channelInbound)}>
							<FieldLabel htmlFor={`variant-${index}-channel-inbound`}>
								Channel inbound
							</FieldLabel>
							<Controller
								control={control}
								name={`variants.${index}.channelInbound`}
								render={({ field }) => (
									<MoneyInput
										id={`variant-${index}-channel-inbound`}
										value={field.value}
										onChange={field.onChange}
										onBlur={field.onBlur}
										error={variantErrors?.channelInbound?.message}
										aria-invalid={Boolean(variantErrors?.channelInbound)}
									/>
								)}
							/>
							<FieldError errors={[variantErrors?.channelInbound]} />
						</Field>
					</div>
				</div>

				<div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-3 text-xs sm:grid-cols-5">
					<div className="flex flex-col gap-0.5">
						<span className="text-muted-foreground">Sales price</span>
						<span className="font-semibold tabular-nums text-foreground">
							{formatCents(calculated.salesPrice)}
						</span>
					</div>
					<div className="flex flex-col gap-0.5">
						<span className="text-muted-foreground">
							Seller fee ({SALES_CHANNEL_LABELS[salesChannel]}{" "}
							{CHANNEL_FEE_PERCENTS[salesChannel]}%)
						</span>
						<span className="font-semibold tabular-nums text-foreground">
							{formatCents(calculated.sellerFee)}
						</span>
					</div>
					<div className="flex flex-col gap-0.5">
						<span className="text-muted-foreground">Total costs</span>
						<span className="font-semibold tabular-nums text-foreground">
							{formatCents(calculated.totalCosts)}
						</span>
					</div>
					<div className="flex flex-col gap-0.5">
						<span className="text-muted-foreground">Margin amount</span>
						<span
							className={cn(
								"font-semibold tabular-nums",
								isNegativeMargin ? "text-destructive" : "text-foreground",
							)}
						>
							{formatSignedCents(calculated.marginAmount)}
						</span>
					</div>
					<div className="flex flex-col gap-0.5">
						<span className="text-muted-foreground">Margin %</span>
						<span
							className={cn(
								"font-semibold tabular-nums",
								isNegativeMargin ? "text-destructive" : "text-foreground",
							)}
						>
							{formatMarginPercent(calculated.marginPercent)}
						</span>
					</div>
				</div>
			</div>
		</div>
	);
}

"use client";

import { AddIcon } from "@assistra/icons";
import { IconX } from "@tabler/icons-react";
import {
	CHANNEL_FEE_PERCENTS,
	FULFILLMENT_TYPES,
	isFulfillmentAllowed,
	productLinkSchema,
	SALES_CHANNELS,
	type SalesChannel,
} from "@workspace/shared";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@workspace/ui/components/select";
import { Textarea } from "@workspace/ui/components/textarea";
import { type KeyboardEvent, useState } from "react";
import { Controller, useFormContext, useWatch } from "react-hook-form";
import { LookupSelect } from "@/features/catalog/components/lookup-select";
import type { ProductFormValues } from "../../form-mapping";
import { FULFILLMENT_LABELS, SALES_CHANNEL_LABELS } from "../../labels";
import { ImageUpload } from "../image-upload";

interface BasicInformationStepProps {
	workspaceId: string | null;
}

function formatLinkChipLabel(rawUrl: string): string {
	try {
		const parsed = new URL(rawUrl);
		const path = parsed.pathname === "/" ? "" : parsed.pathname;
		return `${parsed.host}${path}`;
	} catch {
		return rawUrl;
	}
}

function SectionDivider({ label }: { label: string }) {
	return (
		<div className="flex items-center gap-3">
			<span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
				{label}
			</span>
			<div className="h-px flex-1 bg-border" />
		</div>
	);
}

export function BasicInformationStep({
	workspaceId,
}: BasicInformationStepProps) {
	const {
		control,
		register,
		setValue,
		getValues,
		formState: { errors },
	} = useFormContext<ProductFormValues>();

	const [fulfillmentClearedNotice, setFulfillmentClearedNotice] = useState<
		string | null
	>(null);
	const [linkDraft, setLinkDraft] = useState("");
	const [linkDraftError, setLinkDraftError] = useState<string | null>(null);

	const salesChannel = useWatch({ control, name: "salesChannel" });
	const brandName = useWatch({ control, name: "brandName" });
	const productCategoryName = useWatch({
		control,
		name: "productCategoryName",
	});
	const description = useWatch({ control, name: "description" }) ?? "";
	const links = useWatch({ control, name: "links" }) ?? [];

	const allowedFulfillments = FULFILLMENT_TYPES.filter((type) =>
		salesChannel ? isFulfillmentAllowed(salesChannel, type) : true,
	);

	const handleChannelChange = (nextChannel: SalesChannel) => {
		setValue("salesChannel", nextChannel, {
			shouldDirty: true,
			shouldValidate: true,
		});
		const currentFulfillment = getValues("fulfillment");
		if (
			currentFulfillment &&
			!isFulfillmentAllowed(nextChannel, currentFulfillment)
		) {
			setValue("fulfillment", "", { shouldDirty: true, shouldValidate: true });
			setFulfillmentClearedNotice(
				`${FULFILLMENT_LABELS[currentFulfillment]} is not allowed for ${SALES_CHANNEL_LABELS[nextChannel]} and was cleared.`,
			);
		} else {
			setFulfillmentClearedNotice(null);
		}
	};

	const handleAddLink = () => {
		if (links.length >= 10) return;
		const trimmed = linkDraft.trim();
		if (!trimmed) return;
		const parsed = productLinkSchema.safeParse(trimmed);
		if (!parsed.success) {
			setLinkDraftError(
				parsed.error.issues[0]?.message ?? "Enter a valid http or https URL.",
			);
			return;
		}
		if (links.includes(parsed.data)) {
			setLinkDraftError("This link has already been added.");
			return;
		}
		setLinkDraftError(null);
		setLinkDraft("");
		setValue("links", [...links, parsed.data], {
			shouldDirty: true,
			shouldValidate: true,
		});
	};

	const handleLinkKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "Enter") {
			e.preventDefault();
			e.stopPropagation();
			handleAddLink();
		}
	};

	const handleRemoveLink = (index: number) => {
		setValue(
			"links",
			links.filter((_, i) => i !== index),
			{ shouldDirty: true, shouldValidate: true },
		);
	};

	const linksRootError =
		errors.links && "message" in errors.links ? errors.links : undefined;

	return (
		<div className="flex flex-col gap-6">
			<div>
				<h2 className="text-base font-semibold text-foreground">
					Basic information
				</h2>
				<p className="mt-0.5 text-xs text-muted-foreground">
					Enter essential product identifiers like name, brand, UPC, and ASIN.
				</p>
			</div>

			<SectionDivider label="Identity" />

			<div className="grid grid-cols-1 gap-5 md:grid-cols-2">
				<Field data-invalid={Boolean(errors.brandId)}>
					<FieldLabel htmlFor="product-brand">
						Brand name <span className="text-destructive">*</span>
					</FieldLabel>
					<Controller
						control={control}
						name="brandId"
						render={({ field }) => (
							<LookupSelect
								id="product-brand"
								workspaceId={workspaceId}
								kind="brand"
								value={field.value}
								selectedLabel={brandName}
								placeholder="Select or add brand…"
								aria-invalid={Boolean(errors.brandId)}
								onChange={(id, item) => {
									field.onChange(id);
									field.onBlur();
									setValue("brandName", item?.name ?? "", {
										shouldDirty: false,
									});
								}}
							/>
						)}
					/>
					<FieldError errors={[errors.brandId]} />
				</Field>

				<Field data-invalid={Boolean(errors.productCategoryId)}>
					<FieldLabel htmlFor="product-category">
						Product category <span className="text-destructive">*</span>
					</FieldLabel>
					<Controller
						control={control}
						name="productCategoryId"
						render={({ field }) => (
							<LookupSelect
								id="product-category"
								workspaceId={workspaceId}
								kind="product-category"
								value={field.value}
								selectedLabel={productCategoryName}
								placeholder="Select or add category…"
								aria-invalid={Boolean(errors.productCategoryId)}
								onChange={(id, item) => {
									field.onChange(id);
									field.onBlur();
									setValue("productCategoryName", item?.name ?? "", {
										shouldDirty: false,
									});
								}}
							/>
						)}
					/>
					<FieldError errors={[errors.productCategoryId]} />
				</Field>

				<Field data-invalid={Boolean(errors.name)} className="md:col-span-2">
					<FieldLabel htmlFor="product-name">
						Product name <span className="text-destructive">*</span>
					</FieldLabel>
					<Input
						id="product-name"
						placeholder="e.g. Ergonomic Wireless Mouse"
						aria-invalid={Boolean(errors.name)}
						{...register("name")}
					/>
					<FieldError errors={[errors.name]} />
				</Field>

				<Field data-invalid={Boolean(errors.upc)}>
					<FieldLabel htmlFor="product-upc">
						UPC <span className="text-destructive">*</span>
					</FieldLabel>
					<Input
						id="product-upc"
						type="text"
						inputMode="numeric"
						maxLength={14}
						placeholder="Numbers only (12 to 14 digits)"
						aria-invalid={Boolean(errors.upc)}
						{...register("upc")}
					/>
					<FieldError errors={[errors.upc]} />
				</Field>

				<Field data-invalid={Boolean(errors.asin)}>
					<FieldLabel htmlFor="product-asin">ASIN</FieldLabel>
					<Input
						id="product-asin"
						type="text"
						maxLength={20}
						placeholder="Optional (e.g. B08N5WRWNW)"
						aria-invalid={Boolean(errors.asin)}
						{...register("asin")}
					/>
					<FieldError errors={[errors.asin]} />
				</Field>

				<Field data-invalid={Boolean(errors.fulfillment)}>
					<FieldLabel htmlFor="product-fulfillment">
						Fulfillment <span className="text-destructive">*</span>
					</FieldLabel>
					<Controller
						control={control}
						name="fulfillment"
						render={({ field }) => (
							<Select
								value={field.value}
								onValueChange={(val) => {
									setFulfillmentClearedNotice(null);
									field.onChange(val);
									field.onBlur();
								}}
							>
								<SelectTrigger
									id="product-fulfillment"
									aria-invalid={Boolean(errors.fulfillment)}
								>
									<SelectValue placeholder="Select fulfillment…" />
								</SelectTrigger>
								<SelectContent>
									{allowedFulfillments.map((type) => (
										<SelectItem key={type} value={type}>
											{FULFILLMENT_LABELS[type]}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						)}
					/>
					{fulfillmentClearedNotice ? (
						<p className="text-xs text-amber-600 dark:text-amber-400">
							{fulfillmentClearedNotice}
						</p>
					) : null}
					<FieldError errors={[errors.fulfillment]} />
				</Field>

				<Field data-invalid={Boolean(errors.salesChannel)}>
					<FieldLabel htmlFor="product-sales-channel">
						Sales channel <span className="text-destructive">*</span>
					</FieldLabel>
					<Controller
						control={control}
						name="salesChannel"
						render={({ field }) => (
							<Select
								value={field.value}
								onValueChange={(val) =>
									handleChannelChange(val as SalesChannel)
								}
							>
								<SelectTrigger
									id="product-sales-channel"
									aria-invalid={Boolean(errors.salesChannel)}
								>
									<SelectValue placeholder="Select channel…" />
								</SelectTrigger>
								<SelectContent>
									{SALES_CHANNELS.map((channel) => (
										<SelectItem key={channel} value={channel}>
											{SALES_CHANNEL_LABELS[channel]} (
											{CHANNEL_FEE_PERCENTS[channel]}% fee)
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						)}
					/>
					<FieldError errors={[errors.salesChannel]} />
				</Field>

				<div className="flex flex-col gap-2 md:col-span-2">
					<div className="flex items-center justify-between gap-2">
						<FieldLabel htmlFor="product-link-input">Links</FieldLabel>
						<span className="text-xs tabular-nums text-muted-foreground">
							{links.length} / 10
						</span>
					</div>
					<div className="flex items-center gap-2">
						<Input
							id="product-link-input"
							type="url"
							value={linkDraft}
							onChange={(e) => {
								setLinkDraft(e.target.value);
								if (linkDraftError) setLinkDraftError(null);
							}}
							onKeyDown={handleLinkKeyDown}
							placeholder="https://"
							disabled={links.length >= 10}
							aria-invalid={Boolean(linkDraftError || linksRootError)}
						/>
						<Button
							type="button"
							variant="outline"
							onClick={handleAddLink}
							disabled={links.length >= 10 || linkDraft.trim().length === 0}
						>
							<AddIcon className="size-4" />
							Add
						</Button>
					</div>
					{linkDraftError ? (
						<p className="text-xs text-destructive">{linkDraftError}</p>
					) : null}
					<FieldError errors={[linksRootError]} />

					{links.length > 0 ? (
						<div className="flex flex-wrap gap-1.5 pt-0.5">
							{links.map((url, index) => (
								<Badge
									key={url}
									variant="neutral"
									shape="pill"
									size="md"
									className="gap-1.5 pr-1.5 text-foreground"
								>
									<a
										href={url}
										target="_blank"
										rel="noopener noreferrer"
										className="max-w-[260px] truncate hover:underline"
									>
										{formatLinkChipLabel(url)}
									</a>
									<button
										type="button"
										aria-label={`Remove link ${formatLinkChipLabel(url)}`}
										onClick={() => handleRemoveLink(index)}
										className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
									>
										<IconX className="size-3" />
									</button>
								</Badge>
							))}
						</div>
					) : null}
				</div>

				<Field
					data-invalid={Boolean(errors.description)}
					className="md:col-span-2"
				>
					<div className="flex items-center justify-between gap-2">
						<FieldLabel htmlFor="product-description">
							Describe your product
						</FieldLabel>
						<span className="text-xs tabular-nums text-muted-foreground">
							{description.length} / 2000
						</span>
					</div>
					<Textarea
						id="product-description"
						rows={4}
						maxLength={2000}
						placeholder="Short summary of the product"
						aria-invalid={Boolean(errors.description)}
						{...register("description")}
					/>
					<FieldError errors={[errors.description]} />
				</Field>
			</div>

			<SectionDivider label="Media" />

			<Field>
				<FieldLabel htmlFor="product-image">Product image</FieldLabel>
				<Controller
					control={control}
					name="image"
					render={({ field }) => (
						<ImageUpload
							id="product-image"
							workspaceId={workspaceId}
							value={field.value}
							onChange={field.onChange}
						/>
					)}
				/>
			</Field>
		</div>
	);
}

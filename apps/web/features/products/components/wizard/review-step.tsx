"use client";

import { formatCents } from "@workspace/shared";
import { Badge } from "@workspace/ui/components/badge";
import { cn } from "@workspace/ui/lib/utils";
import { useFormContext, useWatch } from "react-hook-form";
import {
	formValuesToDetailPreview,
	type ProductFormValues,
} from "../../form-mapping";
import { FULFILLMENT_LABELS, SALES_CHANNEL_LABELS } from "../../labels";

interface ReviewStepProps {
	workspaceId: string | null;
}

function buildContentSummary(values: ProductFormValues): string {
	const parts: string[] = [];
	if (values.content.title.trim()) parts.push("title");
	if (values.content.subtitle.trim()) parts.push("subtitle");
	if (values.content.about.trim()) parts.push("about");
	if (values.content.description.trim()) parts.push("description");
	if (values.content.keywords.length > 0) {
		parts.push(
			`${values.content.keywords.length} ${values.content.keywords.length === 1 ? "keyword" : "keywords"}`,
		);
	}
	if (values.content.aplusContent.trim()) parts.push("A+ content");
	const nonEmptyFaqs = values.faqs.filter(
		(f) => f.question.trim().length > 0 || f.answer.trim().length > 0,
	).length;
	if (nonEmptyFaqs > 0) {
		parts.push(`${nonEmptyFaqs} ${nonEmptyFaqs === 1 ? "FAQ" : "FAQs"}`);
	}

	if (parts.length === 0) {
		return "No optional content, keywords, or FAQs added.";
	}
	const formatted =
		parts.length === 1
			? parts[0]
			: `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
	const capitalized =
		(formatted?.charAt(0).toUpperCase() ?? "") + (formatted?.slice(1) ?? "");
	return `${capitalized} ready.`;
}

export function ReviewStep({ workspaceId }: ReviewStepProps) {
	const { control } = useFormContext<ProductFormValues>();
	const values = useWatch({ control }) as ProductFormValues;
	const preview = formValuesToDetailPreview(values, workspaceId ?? "");

	const asinUpc = [preview.asin || "—", preview.upc || "—"].join(" / ");

	return (
		<div className="flex flex-col gap-6">
			<div>
				<h2 className="text-base font-semibold text-foreground">
					Review product
				</h2>
				<p className="mt-0.5 text-xs text-muted-foreground">
					Preview product information from all steps before submitting.
				</p>
			</div>

			<div className="flex flex-col gap-6 sm:flex-row sm:items-start">
				{preview.image ? (
					// eslint-disable-next-line @next/next/no-img-element
					<img
						src={preview.image.thumbnailUrl}
						alt={preview.name || "Product image"}
						className="size-40 shrink-0 rounded-xl border border-border object-cover"
					/>
				) : (
					<div className="flex size-40 shrink-0 items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 text-xs text-muted-foreground">
						No image
					</div>
				)}

				<dl className="grid flex-1 grid-cols-[110px_1fr] gap-x-4 gap-y-2.5 text-sm">
					<dt className="text-muted-foreground">Product</dt>
					<dd className="font-medium text-foreground">
						{preview.name.trim() || "—"}
					</dd>

					<dt className="text-muted-foreground">Brand</dt>
					<dd className="font-medium text-foreground">
						{preview.brand.name !== "—" ? preview.brand.name : "—"}
					</dd>

					<dt className="text-muted-foreground">Category</dt>
					<dd className="font-medium text-foreground">
						{preview.productCategory.name !== "—"
							? preview.productCategory.name
							: "—"}
					</dd>

					<dt className="text-muted-foreground">ASIN / UPC</dt>
					<dd className="font-mono text-xs font-medium text-foreground">
						{asinUpc}
					</dd>

					<dt className="text-muted-foreground">Channel</dt>
					<dd>
						<Badge variant="neutral">
							{SALES_CHANNEL_LABELS[preview.salesChannel]}
						</Badge>
					</dd>

					<dt className="text-muted-foreground">Fulfillment</dt>
					<dd>
						<Badge variant="primary">
							{FULFILLMENT_LABELS[preview.fulfillment]}
						</Badge>
					</dd>
				</dl>
			</div>

			<div className="rounded-xl border border-border bg-card p-4">
				<h3 className="mb-3 text-sm font-semibold text-foreground">
					Variants ({preview.variants.length})
				</h3>
				<div className="flex flex-col divide-y divide-border">
					{preview.variants.map((variant, index) => {
						const isNegative = variant.marginAmount < 0;
						return (
							<div
								key={variant.id || `review-var-${index}`}
								className="grid grid-cols-1 gap-2 py-2.5 text-sm first:pt-0 last:pb-0 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-center sm:gap-4"
							>
								<span className="truncate text-muted-foreground">
									{variant.name.trim() || `Variant #${index + 1}`}
								</span>
								<span className="truncate font-mono text-xs font-medium text-foreground">
									{variant.sku.trim() ? `SKU ${variant.sku}` : "SKU not set"}
								</span>
								<span className="font-medium tabular-nums text-foreground">
									{formatCents(variant.sellingPrice)}
								</span>
								<span
									className={cn(
										"font-medium tabular-nums",
										isNegative ? "text-destructive" : "text-foreground",
									)}
								>
									Margin{" "}
									{variant.marginPercent === null
										? "—"
										: `${variant.marginPercent.toFixed(1)}%`}
								</span>
							</div>
						);
					})}
				</div>
			</div>

			<div className="rounded-xl border border-border bg-card p-4">
				<h3 className="mb-1 text-sm font-semibold text-foreground">
					Content and SEO
				</h3>
				<p className="text-xs text-muted-foreground">
					{buildContentSummary(values)}
				</p>
			</div>
		</div>
	);
}

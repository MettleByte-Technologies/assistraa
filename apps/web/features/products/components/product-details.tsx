"use client";

import { IconExternalLink } from "@tabler/icons-react";
import {
	formatCents,
	type ProductDetailDto,
	type ProductVariantDto,
} from "@workspace/shared";
import { Badge } from "@workspace/ui/components/badge";
import { Separator } from "@workspace/ui/components/separator";
import { cn } from "@workspace/ui/lib/utils";
import { FULFILLMENT_LABELS, SALES_CHANNEL_LABELS } from "../labels";
import { sanitizeProductHtml } from "../sanitize-html";

const RICH_CONTENT_CLASS =
	"text-sm text-foreground break-words [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-2.5 [&_h3]:mb-1 [&_h3]:text-sm [&_h3]:font-semibold [&_h4]:mt-2 [&_h4]:mb-1 [&_h4]:text-sm [&_h4]:font-medium [&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-muted-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2";

function SanitizedRichText({
	html,
	mode = "rich",
	className,
}: {
	html: string | null | undefined;
	mode?: "rich" | "inline";
	className?: string;
}) {
	const safeHtml = sanitizeProductHtml(html, mode);
	if (!safeHtml) return null;
	return (
		<div
			className={cn(RICH_CONTENT_CLASS, className)}
			// biome-ignore lint/security/noDangerouslySetInnerHtml: double-sanitized on server and client with DOMPurify allowlist
			dangerouslySetInnerHTML={{ __html: safeHtml }}
		/>
	);
}

function getLinkHost(rawUrl: string): string | null {
	try {
		const parsed = new URL(rawUrl);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			return null;
		}
		return parsed.host;
	} catch {
		return null;
	}
}

function formatSignedCents(cents: number): string {
	if (cents < 0) {
		return `-${formatCents(Math.abs(cents))}`;
	}
	return formatCents(cents);
}

function formatMarginPercent(marginPercent: number | null): string {
	if (marginPercent === null) {
		return "-";
	}
	return `${marginPercent.toFixed(2)}%`;
}

function VariantCostCard({ variant }: { variant: ProductVariantDto }) {
	const isNegativeMargin = variant.marginAmount < 0;

	const costRows: ReadonlyArray<{ label: string; value: string }> = [
		{ label: "Selling price", value: formatCents(variant.sellingPrice) },
		{ label: "Shipping charged", value: formatCents(variant.shippingCharged) },
		{ label: "Sales price", value: formatCents(variant.salesPrice) },
		{
			label: "MAP price",
			value: variant.mapPrice !== null ? formatCents(variant.mapPrice) : "—",
		},
		{ label: "Seller fee", value: formatCents(variant.sellerFee) },
		{ label: "COGS", value: formatCents(variant.cogs) },
		{ label: "Prep & label", value: formatCents(variant.prepAndLabel) },
		{ label: "Channel inbound", value: formatCents(variant.channelInbound) },
		{ label: "Shipping cost", value: formatCents(variant.shippingCost) },
		{
			label: "Inbound warehouse",
			value: formatCents(variant.inboundWarehouse),
		},
		{ label: "Other costs", value: formatCents(variant.otherCosts) },
		{ label: "Total costs", value: formatCents(variant.totalCosts) },
	];

	return (
		<div className="rounded-xl border border-border bg-card p-4">
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div className="flex min-w-0 items-center gap-3">
					{variant.image ? (
						// eslint-disable-next-line @next/next/no-img-element
						<img
							src={variant.image.thumbnailUrl}
							alt={variant.name}
							className="size-10 shrink-0 rounded-lg border border-border object-cover"
						/>
					) : null}
					<div className="min-w-0">
						<p className="font-medium text-foreground">{variant.name}</p>
						<p className="font-mono text-xs text-muted-foreground">
							SKU: {variant.sku}
						</p>
					</div>
				</div>
				<Badge variant="neutral">{variant.variantType.name}</Badge>
			</div>

			<div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-3 text-xs sm:grid-cols-3">
				{costRows.map((row) => (
					<div key={row.label} className="flex flex-col gap-0.5">
						<span className="text-muted-foreground">{row.label}</span>
						<span className="font-medium tabular-nums text-foreground">
							{row.value}
						</span>
					</div>
				))}
				<div className="flex flex-col gap-0.5">
					<span className="text-muted-foreground">Margin amount</span>
					<span
						className={cn(
							"font-semibold tabular-nums",
							isNegativeMargin ? "text-destructive" : "text-foreground",
						)}
					>
						{formatSignedCents(variant.marginAmount)}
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
						{formatMarginPercent(variant.marginPercent)}
					</span>
				</div>
			</div>
		</div>
	);
}

interface ProductDetailsProps {
	product: ProductDetailDto;
}

export function ProductDetails({ product }: ProductDetailsProps) {
	return (
		<div className="flex flex-col gap-6">
			{product.image ? (
				<div className="flex items-center gap-3">
					{/* eslint-disable-next-line @next/next/no-img-element */}
					<img
						src={product.image.thumbnailUrl}
						alt={product.name}
						className="size-16 rounded-xl border border-border object-cover"
					/>
					<div className="min-w-0">
						<p className="font-medium text-foreground">{product.name}</p>
						<p className="text-xs text-muted-foreground">
							{product.brand.name} · {product.productCategory.name}
						</p>
					</div>
				</div>
			) : null}

			<dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm sm:grid-cols-3">
				<div>
					<dt className="text-xs text-muted-foreground">Brand</dt>
					<dd className="mt-0.5 font-medium text-foreground">
						{product.brand.name}
					</dd>
				</div>
				<div>
					<dt className="text-xs text-muted-foreground">Category</dt>
					<dd className="mt-0.5 font-medium text-foreground">
						{product.productCategory.name}
					</dd>
				</div>
				<div>
					<dt className="text-xs text-muted-foreground">UPC</dt>
					<dd className="mt-0.5 font-mono text-xs text-foreground">
						{product.upc ?? "—"}
					</dd>
				</div>
				<div>
					<dt className="text-xs text-muted-foreground">ASIN</dt>
					<dd className="mt-0.5 font-mono text-xs text-foreground">
						{product.asin ?? "—"}
					</dd>
				</div>
				<div>
					<dt className="text-xs text-muted-foreground">Sales Channel</dt>
					<dd className="mt-0.5 font-medium text-foreground">
						{SALES_CHANNEL_LABELS[product.salesChannel]}
					</dd>
				</div>
				<div>
					<dt className="text-xs text-muted-foreground">Fulfillment</dt>
					<dd className="mt-0.5">
						<Badge variant="primary">
							{FULFILLMENT_LABELS[product.fulfillment]}
						</Badge>
					</dd>
				</div>
			</dl>

			{product.links.length > 0 ? (
				<>
					<Separator />
					<div className="flex flex-col gap-2">
						<h3 className="text-xs font-medium text-muted-foreground">Links</h3>
						<ul className="flex flex-wrap gap-2">
							{product.links.map((link) => {
								const host = getLinkHost(link);
								if (!host) return null;
								return (
									<li key={link}>
										<a
											href={link}
											target="_blank"
											rel="noopener noreferrer"
											className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
										>
											<span>{host}</span>
											<IconExternalLink className="size-3.5 text-muted-foreground" />
										</a>
									</li>
								);
							})}
						</ul>
					</div>
				</>
			) : null}

			{product.description ? (
				<>
					<Separator />
					<div className="flex flex-col gap-2">
						<h3 className="text-xs font-medium text-muted-foreground">
							Description
						</h3>
						<p className="whitespace-pre-wrap text-sm text-foreground">
							{product.description}
						</p>
					</div>
				</>
			) : null}

			{product.content.title ||
			product.content.subtitle ||
			product.content.about ||
			product.content.description ||
			product.content.aplusContent ||
			product.content.keywords.length > 0 ? (
				<>
					<Separator />
					<div className="flex flex-col gap-3">
						<h3 className="text-xs font-medium text-muted-foreground">
							Content &amp; media
						</h3>
						<div className="flex flex-col gap-3">
							{product.content.title ? (
								<div className="flex flex-col gap-1">
									<span className="text-xs text-muted-foreground">
										Product title
									</span>
									<SanitizedRichText
										html={product.content.title}
										mode="inline"
										className="font-medium"
									/>
								</div>
							) : null}
							{product.content.subtitle ? (
								<div className="flex flex-col gap-1">
									<span className="text-xs text-muted-foreground">
										Product subtitle
									</span>
									<SanitizedRichText
										html={product.content.subtitle}
										mode="inline"
									/>
								</div>
							) : null}
							{product.content.about ? (
								<div className="flex flex-col gap-1">
									<span className="text-xs text-muted-foreground">
										About product
									</span>
									<SanitizedRichText html={product.content.about} />
								</div>
							) : null}
							{product.content.description ? (
								<div className="flex flex-col gap-1">
									<span className="text-xs text-muted-foreground">
										Product description
									</span>
									<SanitizedRichText html={product.content.description} />
								</div>
							) : null}
							{product.content.keywords.length > 0 ? (
								<div className="flex flex-col gap-1.5">
									<span className="text-xs text-muted-foreground">
										AI keywords ({product.content.keywords.length})
									</span>
									<div className="flex flex-wrap gap-1.5">
										{product.content.keywords.map((kw) => (
											<Badge key={kw.toLowerCase()} variant="neutral">
												{kw}
											</Badge>
										))}
									</div>
								</div>
							) : null}
							{product.content.aplusContent ? (
								<div className="flex flex-col gap-1">
									<span className="text-xs text-muted-foreground">
										Product A+ content
									</span>
									<SanitizedRichText html={product.content.aplusContent} />
								</div>
							) : null}
						</div>
					</div>
				</>
			) : null}

			<Separator />

			<div className="flex flex-col gap-3">
				<h3 className="text-xs font-medium text-muted-foreground">
					Variants ({product.variants.length})
				</h3>
				<div className="flex flex-col gap-3">
					{product.variants.map((variant) => (
						<VariantCostCard key={variant.id} variant={variant} />
					))}
				</div>
			</div>

			{product.faqs.length > 0 ? (
				<>
					<Separator />
					<div className="flex flex-col gap-3">
						<h3 className="text-xs font-medium text-muted-foreground">
							FAQs ({product.faqs.length})
						</h3>
						<div className="flex flex-col gap-3">
							{product.faqs.map((faq, index) => (
								<div
									key={faq.id || `faq-${index}`}
									className="rounded-lg border border-border bg-card p-3.5"
								>
									<p className="whitespace-pre-wrap break-words text-sm font-medium text-foreground">
										{faq.question}
									</p>
									<p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-muted-foreground">
										{faq.answer}
									</p>
								</div>
							))}
						</div>
					</div>
				</>
			) : null}
		</div>
	);
}

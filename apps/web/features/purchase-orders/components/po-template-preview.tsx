"use client";

import {
	computeLineItemTotalCents,
	type PoCurrency,
	type PoLineItemInput,
	type PoSettingsDto,
	type PoShippingMethod,
	type SupplierDto,
	type WarehouseDto,
} from "@workspace/shared";
import { formatPoCurrency, PO_SHIPPING_METHOD_LABELS } from "../labels";

interface PoTemplatePreviewProps {
	poNumber: string;
	poDate: string;
	currency: PoCurrency;
	settings: PoSettingsDto | null | undefined;
	supplier: SupplierDto | undefined;
	supplierEmail: string;
	supplierContact: string;
	warehouse: WarehouseDto | undefined;
	deliveryAddress: string;
	lineItems: readonly (PoLineItemInput & { key?: string })[];
	subtotalCents: number;
	shippingCostCents: number;
	shippingMethod: PoShippingMethod | "";
	dutyCents: number;
	otherChargesCents: number;
	totalCents: number;
	supplierNotes: string;
}

const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	year: "numeric",
});

function formatDisplayDate(iso: string): string {
	if (!iso) return "—";
	const parts = iso.split("-").map(Number);
	const y = parts[0];
	const m = parts[1];
	const d = parts[2];
	if (!y || !m || !d) return iso;
	const date = new Date(y, m - 1, d);
	if (Number.isNaN(date.getTime())) return iso;
	return DISPLAY_DATE_FORMATTER.format(date);
}

function getMonogram(name: string): string {
	const cleaned = name.trim();
	if (!cleaned) return "PO";
	return cleaned.slice(0, 2);
}

export function PoTemplatePreview({
	poNumber,
	poDate,
	currency,
	settings,
	supplier,
	supplierEmail,
	supplierContact,
	warehouse,
	deliveryAddress,
	lineItems,
	subtotalCents,
	shippingCostCents,
	shippingMethod,
	dutyCents,
	otherChargesCents,
	totalCents,
	supplierNotes,
}: PoTemplatePreviewProps) {
	const companyName =
		settings?.tradingName?.trim() || settings?.companyName || "Assistra";
	const senderEmail = settings?.poSenderEmail || "—";
	const shippingLabel = shippingMethod
		? `Shipping (${PO_SHIPPING_METHOD_LABELS[shippingMethod]})`
		: "Shipping";

	return (
		<div className="rounded-xl bg-[#e9ecec] p-4 sm:p-6">
			<div className="mx-auto flex max-w-3xl flex-col bg-white p-6 text-[13px] leading-relaxed text-[#17232a] tabular-nums shadow-xs sm:p-10">
				{/* Header */}
				<header className="flex flex-col justify-between gap-6 border-b-2 border-[#064e4c] pb-6 sm:flex-row sm:items-start">
					<div className="flex items-center gap-3 text-xl font-bold text-[#064e4c]">
						{settings?.logoUrl ? (
							<img
								src={settings.logoUrl}
								alt={companyName}
								className="h-10 w-auto max-w-[140px] object-contain"
							/>
						) : (
							<span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#064e4c] text-sm font-bold text-white">
								{getMonogram(companyName)}
							</span>
						)}
						<span>{companyName}</span>
					</div>

					<div className="sm:text-right">
						<h1 className="text-2xl font-semibold tracking-tight text-[#17232a]">
							Purchase order
						</h1>
						<dl className="mt-2 grid grid-cols-[auto_auto] justify-start gap-x-4 gap-y-0.5 sm:justify-end">
							<dt className="text-[#617078]">PO number</dt>
							<dd className="font-semibold">{poNumber}</dd>
							<dt className="text-[#617078]">PO date</dt>
							<dd className="font-semibold">{formatDisplayDate(poDate)}</dd>
						</dl>
					</div>
				</header>

				{/* Parties */}
				<div className="grid grid-cols-1 gap-8 py-7 sm:grid-cols-2">
					<section>
						<h2 className="mb-2 border-b border-[#d8dfe1] pb-1.5 text-xs font-semibold text-[#064e4c]">
							Supplier
						</h2>
						<p className="mb-1.5 text-base font-semibold text-[#17232a]">
							{supplier?.name ?? "—"}
						</p>
						<dl className="grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1">
							<dt className="text-[#617078]">Email</dt>
							<dd className="break-all">{supplierEmail || "—"}</dd>
							<dt className="text-[#617078]">Phone</dt>
							<dd>{supplierContact || "—"}</dd>
						</dl>
					</section>

					<section>
						<h2 className="mb-2 border-b border-[#d8dfe1] pb-1.5 text-xs font-semibold text-[#064e4c]">
							Deliver to
						</h2>
						<p className="mb-1.5 text-base font-semibold text-[#17232a]">
							{warehouse?.name ?? "—"}
						</p>
						<dl className="grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1">
							<dt className="text-[#617078]">Address</dt>
							<dd className="break-words">{deliveryAddress || "—"}</dd>
							<dt className="text-[#617078]">Contact person</dt>
							<dd>{warehouse?.contactPerson || "—"}</dd>
							<dt className="text-[#617078]">Phone</dt>
							<dd>{warehouse?.phone || "—"}</dd>
						</dl>
					</section>
				</div>

				{/* Line Items */}
				<div className="overflow-x-auto">
					<table className="w-full border-collapse">
						<thead>
							<tr className="border-b-[1.5px] border-[#17232a] text-left text-xs font-semibold text-[#617078]">
								<th className="w-8 pb-2 pr-2">#</th>
								<th className="px-2 pb-2">Item name</th>
								<th className="px-2 pb-2">SKU</th>
								<th className="px-2 pb-2 text-right">Qty</th>
								<th className="px-2 pb-2 text-right whitespace-nowrap">
									Unit price ({currency})
								</th>
								<th className="pb-2 pl-2 text-right">Total</th>
							</tr>
						</thead>
						<tbody>
							{lineItems.length === 0 ? (
								<tr>
									<td
										colSpan={6}
										className="border-b border-[#d8dfe1] py-4 text-center text-xs text-[#617078]"
									>
										No line items added
									</td>
								</tr>
							) : (
								lineItems.map((item, idx) => {
									const lineTotal = computeLineItemTotalCents(
										item.quantity,
										item.unitPriceCents,
									);
									return (
										<tr
											key={
												item.key ??
												`${item.poItemId ?? ""}-${item.itemName}-${item.sku ?? ""}`
											}
											className="border-b border-[#d8dfe1] align-top"
										>
											<td className="py-3 pr-2 text-[#617078]">{idx + 1}</td>
											<td className="px-2 py-3 font-medium">
												{item.itemName || "—"}
											</td>
											<td className="px-2 py-3 text-[#617078]">
												{item.sku || "—"}
											</td>
											<td className="px-2 py-3 text-right whitespace-nowrap">
												{item.quantity}
											</td>
											<td className="px-2 py-3 text-right whitespace-nowrap">
												{formatPoCurrency(item.unitPriceCents, currency)}
											</td>
											<td className="py-3 pl-2 text-right font-semibold whitespace-nowrap">
												{formatPoCurrency(lineTotal, currency)}
											</td>
										</tr>
									);
								})
							)}
						</tbody>
					</table>
				</div>

				{/* Totals */}
				<dl className="mt-5 ml-auto w-full space-y-1 sm:w-72">
					<div className="flex justify-between py-1">
						<dt className="text-[#617078]">Subtotal</dt>
						<dd className="font-medium">
							{formatPoCurrency(subtotalCents, currency)}
						</dd>
					</div>
					<div className="flex justify-between py-1">
						<dt className="text-[#617078]">{shippingLabel}</dt>
						<dd className="font-medium">
							{shippingCostCents > 0
								? formatPoCurrency(shippingCostCents, currency)
								: "—"}
						</dd>
					</div>
					<div className="flex justify-between py-1">
						<dt className="text-[#617078]">Import duty</dt>
						<dd className="font-medium">
							{dutyCents > 0 ? formatPoCurrency(dutyCents, currency) : "—"}
						</dd>
					</div>
					<div className="flex justify-between py-1">
						<dt className="text-[#617078]">Other charges</dt>
						<dd className="font-medium">
							{otherChargesCents > 0
								? formatPoCurrency(otherChargesCents, currency)
								: "—"}
						</dd>
					</div>
					<div className="mt-2 flex items-baseline justify-between border-t-2 border-[#064e4c] pt-2.5">
						<dt className="text-sm font-semibold text-[#17232a]">Total</dt>
						<dd className="text-xl font-bold text-[#064e4c]">
							{formatPoCurrency(totalCents, currency)}
						</dd>
					</div>
				</dl>

				{/* Notes */}
				<section className="mt-8">
					<h2 className="mb-2 border-b border-[#d8dfe1] pb-1.5 text-xs font-semibold text-[#064e4c]">
						Notes
					</h2>
					{supplierNotes.trim() || settings?.poStandardTerms?.trim() ? (
						<div className="space-y-2 text-xs text-[#17232a]">
							{supplierNotes.trim() ? (
								<p className="whitespace-pre-line">{supplierNotes}</p>
							) : null}
							{settings?.poStandardTerms?.trim() ? (
								<p className="whitespace-pre-line text-[#617078]">
									{settings.poStandardTerms}
								</p>
							) : null}
						</div>
					) : (
						<div className="h-12" />
					)}
				</section>

				{/* Footer */}
				<footer className="mt-10 pt-4">
					<p className="mb-4 text-xs font-medium text-[#17232a]">
						{senderEmail}
					</p>
					<div className="flex flex-col justify-between gap-2 border-t-2 border-[#d99a16] pt-2.5 text-[11px] text-[#617078] sm:flex-row">
						<strong className="font-semibold text-[#064e4c]">
							Thank you for your business!
						</strong>
						<span>AI powered business assistant, powered by Assistra.ai</span>
					</div>
				</footer>
			</div>
		</div>
	);
}

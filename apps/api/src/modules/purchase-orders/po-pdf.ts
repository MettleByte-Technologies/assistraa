import {
	formatCents,
	type PoSettingsDto,
	type PoShippingMethod,
	type PurchaseOrderDetailDto,
} from "@workspace/shared";
import PDFDocument from "pdfkit";

const INK = "#17232a";
const MUTED = "#617078";
const RULE = "#d8dfe1";
const BRAND = "#064e4c";
const GOLD = "#d99a16";

const SHIPPING_METHOD_LABELS: Record<PoShippingMethod, string> = {
	EXPRESS_COURIER: "Express Courier",
	SEA_FREIGHT: "Sea Freight",
	AIR_FREIGHT: "Air Freight",
};

const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	year: "numeric",
	timeZone: "UTC",
});

function formatMoney(cents: number, currency: string): string {
	if (currency === "USD") {
		return formatCents(cents);
	}
	return `${currency} ${(cents / 100).toFixed(2)}`;
}

function formatDisplayDate(iso: string): string {
	if (!iso) return "—";
	const date = new Date(`${iso}T00:00:00.000Z`);
	if (Number.isNaN(date.getTime())) return iso;
	return DISPLAY_DATE_FORMATTER.format(date);
}

function getMonogram(name: string): string {
	const cleaned = name.trim();
	return cleaned ? cleaned.slice(0, 2) : "PO";
}

/**
 * Generates a Purchase Order PDF document buffer matching po-template-preview.tsx.
 */
export function generatePurchaseOrderPdf(params: {
	po: PurchaseOrderDetailDto;
	settings: PoSettingsDto | null;
	warehouseContact?: {
		contactPerson: string | null;
		phone: string | null;
	} | null;
}): Promise<Buffer> {
	const { po, settings, warehouseContact } = params;

	return new Promise((resolve, reject) => {
		const doc = new PDFDocument({ size: "A4", margin: 48 });
		const chunks: Buffer[] = [];

		doc.on("data", (chunk: Buffer) => chunks.push(chunk));
		doc.on("end", () => resolve(Buffer.concat(chunks)));
		doc.on("error", reject);

		const left = 48;
		const right = 547;
		const width = right - left;

		const companyName =
			settings?.tradingName?.trim() || settings?.companyName || "Assistra";

		// Header: Brand monogram + name (left), Purchase order + meta (right)
		doc.roundedRect(left, 48, 34, 34, 6).fill(BRAND);
		doc
			.fillColor("#ffffff")
			.font("Helvetica-Bold")
			.fontSize(12)
			.text(getMonogram(companyName), left, 59, {
				width: 34,
				align: "center",
			});

		doc
			.fillColor(BRAND)
			.font("Helvetica-Bold")
			.fontSize(18)
			.text(companyName, left + 44, 55, { width: 220 });

		doc
			.fillColor(INK)
			.font("Helvetica-Bold")
			.fontSize(20)
			.text("Purchase order", 310, 46, { width: right - 310, align: "right" });

		doc
			.fillColor(MUTED)
			.font("Helvetica")
			.fontSize(9.5)
			.text("PO number", 350, 74, { width: 95, align: "right" })
			.text("PO date", 350, 89, { width: 95, align: "right" });

		doc
			.fillColor(INK)
			.font("Helvetica-Bold")
			.fontSize(9.5)
			.text(po.poNumber, 452, 74, { width: right - 452, align: "right" })
			.text(formatDisplayDate(po.poDate), 452, 89, {
				width: right - 452,
				align: "right",
			});

		doc
			.moveTo(left, 114)
			.lineTo(right, 114)
			.strokeColor(BRAND)
			.lineWidth(2)
			.stroke();

		// Parties Grid: Supplier (left) | Deliver to (right)
		const partyY = 132;
		const colWidth = 232;
		const rightColX = left + colWidth + 35;

		doc
			.fillColor(BRAND)
			.font("Helvetica-Bold")
			.fontSize(10)
			.text("Supplier", left, partyY);
		doc
			.moveTo(left, partyY + 15)
			.lineTo(left + colWidth, partyY + 15)
			.strokeColor(RULE)
			.lineWidth(1)
			.stroke();

		doc
			.fillColor(INK)
			.font("Helvetica-Bold")
			.fontSize(12)
			.text(po.supplierName, left, partyY + 23, { width: colWidth });
		doc.font("Helvetica").fontSize(9.5);
		doc
			.fillColor(MUTED)
			.text("Email", left, partyY + 44)
			.fillColor(INK)
			.text(po.supplierEmail || "—", left + 55, partyY + 44, {
				width: colWidth - 55,
			});
		doc
			.fillColor(MUTED)
			.text("Phone", left, partyY + 59)
			.fillColor(INK)
			.text(po.supplierContact || "—", left + 55, partyY + 59, {
				width: colWidth - 55,
			});

		doc
			.fillColor(BRAND)
			.font("Helvetica-Bold")
			.fontSize(10)
			.text("Deliver to", rightColX, partyY);
		doc
			.moveTo(rightColX, partyY + 15)
			.lineTo(right, partyY + 15)
			.strokeColor(RULE)
			.lineWidth(1)
			.stroke();

		doc
			.fillColor(INK)
			.font("Helvetica-Bold")
			.fontSize(12)
			.text(po.warehouseName, rightColX, partyY + 23, { width: colWidth });
		doc.font("Helvetica").fontSize(9.5);
		doc
			.fillColor(MUTED)
			.text("Address", rightColX, partyY + 44)
			.fillColor(INK)
			.text(po.deliveryAddress || "—", rightColX + 82, partyY + 44, {
				width: colWidth - 82,
			});
		const addrBottomY = Math.max(doc.y + 3, partyY + 59);
		doc
			.fillColor(MUTED)
			.text("Contact person", rightColX, addrBottomY)
			.fillColor(INK)
			.text(
				warehouseContact?.contactPerson || "—",
				rightColX + 82,
				addrBottomY,
				{ width: colWidth - 82 },
			);
		doc
			.fillColor(MUTED)
			.text("Phone", rightColX, addrBottomY + 15)
			.fillColor(INK)
			.text(warehouseContact?.phone || "—", rightColX + 82, addrBottomY + 15, {
				width: colWidth - 82,
			});

		// Line Items Table
		let y = Math.max(242, addrBottomY + 42);
		doc
			.fillColor(MUTED)
			.font("Helvetica-Bold")
			.fontSize(9)
			.text("#", left, y, { width: 24 })
			.text("Item name", left + 28, y, { width: 180 })
			.text("SKU", left + 212, y, { width: 88 })
			.text("Qty", left + 304, y, { width: 42, align: "right" })
			.text(`Unit price (${po.currency})`, left + 350, y, {
				width: 82,
				align: "right",
			})
			.text("Total", left + 436, y, { width: 63, align: "right" });

		y += 16;
		doc
			.moveTo(left, y)
			.lineTo(right, y)
			.strokeColor(INK)
			.lineWidth(1.5)
			.stroke();
		y += 10;

		for (let i = 0; i < po.lineItems.length; i += 1) {
			const item = po.lineItems[i];
			if (!item) continue;
			if (y > 690) {
				doc.addPage();
				y = 48;
			}
			doc
				.font("Helvetica")
				.fontSize(9.5)
				.fillColor(MUTED)
				.text(String(i + 1), left, y, { width: 24 })
				.fillColor(INK)
				.text(item.itemName, left + 28, y, { width: 180 })
				.fillColor(MUTED)
				.text(item.sku || "—", left + 212, y, { width: 88 })
				.fillColor(INK)
				.text(String(item.quantity), left + 304, y, {
					width: 42,
					align: "right",
				})
				.text(formatMoney(item.unitPriceCents, po.currency), left + 350, y, {
					width: 82,
					align: "right",
				})
				.font("Helvetica-Bold")
				.text(formatMoney(item.totalCents, po.currency), left + 436, y, {
					width: 63,
					align: "right",
				});

			y += 22;
			doc
				.moveTo(left, y - 6)
				.lineTo(right, y - 6)
				.strokeColor(RULE)
				.lineWidth(0.75)
				.stroke();
		}

		// Totals Summary
		y += 10;
		const totalsX = 325;
		const shippingLabel = po.shippingMethod
			? `Shipping (${SHIPPING_METHOD_LABELS[po.shippingMethod]})`
			: "Shipping";

		const chargeRows: Array<[string, string]> = [
			["Subtotal", formatMoney(po.subtotalCents, po.currency)],
			[
				shippingLabel,
				po.shippingCostCents > 0
					? formatMoney(po.shippingCostCents, po.currency)
					: "—",
			],
			[
				"Import duty",
				po.dutyCents > 0 ? formatMoney(po.dutyCents, po.currency) : "—",
			],
			[
				"Other charges",
				po.otherChargesCents > 0
					? formatMoney(po.otherChargesCents, po.currency)
					: "—",
			],
		];

		for (const [label, value] of chargeRows) {
			doc
				.font("Helvetica")
				.fontSize(9.5)
				.fillColor(MUTED)
				.text(label, totalsX, y, { width: 135 })
				.font("Helvetica-Bold")
				.fillColor(INK)
				.text(value, totalsX + 135, y, {
					width: right - (totalsX + 135),
					align: "right",
				});
			y += 17;
		}

		y += 4;
		doc
			.moveTo(totalsX, y)
			.lineTo(right, y)
			.strokeColor(BRAND)
			.lineWidth(2)
			.stroke();
		y += 10;

		doc
			.font("Helvetica-Bold")
			.fontSize(11)
			.fillColor(INK)
			.text("Total", totalsX, y + 3, { width: 90 })
			.fontSize(17)
			.fillColor(BRAND)
			.text(formatMoney(po.totalCents, po.currency), totalsX + 90, y, {
				width: right - (totalsX + 90),
				align: "right",
			});

		// Notes
		y += 38;
		if (y > 680) {
			doc.addPage();
			y = 48;
		}
		doc
			.fillColor(BRAND)
			.font("Helvetica-Bold")
			.fontSize(10)
			.text("Notes", left, y);
		doc
			.moveTo(left, y + 15)
			.lineTo(right, y + 15)
			.strokeColor(RULE)
			.lineWidth(1)
			.stroke();
		y += 23;

		if (po.supplierNotes?.trim()) {
			doc
				.fillColor(INK)
				.font("Helvetica")
				.fontSize(9.5)
				.text(po.supplierNotes, left, y, { width });
			y = doc.y + 8;
		}
		if (settings?.poStandardTerms?.trim()) {
			doc
				.fillColor(MUTED)
				.font("Helvetica")
				.fontSize(9)
				.text(settings.poStandardTerms, left, y, { width });
		}

		// Footer
		const footerY = 746;
		if (settings?.poSenderEmail) {
			doc
				.fillColor(INK)
				.font("Helvetica-Bold")
				.fontSize(9.5)
				.text(settings.poSenderEmail, left, footerY - 22);
		}
		doc
			.moveTo(left, footerY)
			.lineTo(right, footerY)
			.strokeColor(GOLD)
			.lineWidth(2)
			.stroke();
		doc
			.fillColor(BRAND)
			.font("Helvetica-Bold")
			.fontSize(8.5)
			.text("Thank you for your business!", left, footerY + 8);
		doc
			.fillColor(MUTED)
			.font("Helvetica")
			.fontSize(8.5)
			.text(
				"AI powered business assistant, powered by Assistra.ai",
				left + 180,
				footerY + 8,
				{ width: width - 180, align: "right" },
			);

		doc.end();
	});
}

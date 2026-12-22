import {
	formatCents,
	type PoSettingsDto,
	type PurchaseOrderDetailDto,
} from "@workspace/shared";
import PDFDocument from "pdfkit";

function formatMoney(cents: number, currency: string): string {
	if (currency === "USD") {
		return formatCents(cents);
	}
	return `${currency} ${(cents / 100).toFixed(2)}`;
}

/**
 * Generates a Purchase Order PDF document buffer using PDFKit.
 */
export function generatePurchaseOrderPdf(params: {
	po: PurchaseOrderDetailDto;
	settings: PoSettingsDto | null;
}): Promise<Buffer> {
	const { po, settings } = params;

	return new Promise((resolve, reject) => {
		const doc = new PDFDocument({ size: "A4", margin: 48 });
		const chunks: Buffer[] = [];

		doc.on("data", (chunk: Buffer) => chunks.push(chunk));
		doc.on("end", () => resolve(Buffer.concat(chunks)));
		doc.on("error", reject);

		const accent = "#2c7381";
		const dark = "#1c1c1c";
		const muted = "#555555";
		const border = "#d9e1e2";

		// Header
		doc
			.fillColor(accent)
			.font("Helvetica-Bold")
			.fontSize(20)
			.text("PURCHASE ORDER", 48, 48);

		doc
			.fillColor(dark)
			.font("Helvetica-Bold")
			.fontSize(12)
			.text(po.poNumber, 48, 74);

		// Issuing Company (Right-aligned)
		const companyName = settings?.companyName ?? "Assistra";
		doc
			.fillColor(dark)
			.font("Helvetica-Bold")
			.fontSize(11)
			.text(companyName, 320, 48, { align: "right" });
		if (settings?.addressLine) {
			const cityLine = [settings.city, settings.state, settings.zipCode]
				.filter(Boolean)
				.join(", ");
			doc
				.fillColor(muted)
				.font("Helvetica")
				.fontSize(9)
				.text(settings.addressLine, 320, 64, { align: "right" });
			if (cityLine) {
				doc.text(cityLine, 320, 76, { align: "right" });
			}
			if (settings.poSenderEmail) {
				doc.text(settings.poSenderEmail, 320, 88, { align: "right" });
			}
		}

		doc
			.moveTo(48, 114)
			.lineTo(547, 114)
			.strokeColor(border)
			.lineWidth(1)
			.stroke();

		// Metadata Grid: Supplier / Ship To / PO Info
		const metaY = 128;
		doc
			.fillColor(muted)
			.font("Helvetica-Bold")
			.fontSize(8)
			.text("SUPPLIER", 48, metaY);
		doc
			.fillColor(dark)
			.font("Helvetica-Bold")
			.fontSize(10)
			.text(po.supplierName, 48, metaY + 14);
		doc.fillColor(muted).font("Helvetica").fontSize(9);
		if (po.supplierEmail) {
			doc.text(po.supplierEmail, 48, metaY + 28, { width: 160 });
		}
		if (po.supplierContact) {
			doc.text(po.supplierContact, 48, metaY + 42, { width: 160 });
		}

		doc
			.fillColor(muted)
			.font("Helvetica-Bold")
			.fontSize(8)
			.text("DELIVER TO", 225, metaY);
		doc
			.fillColor(dark)
			.font("Helvetica-Bold")
			.fontSize(10)
			.text(po.warehouseName, 225, metaY + 14);
		doc
			.fillColor(muted)
			.font("Helvetica")
			.fontSize(9)
			.text(po.deliveryAddress, 225, metaY + 28, { width: 165 });

		doc
			.fillColor(muted)
			.font("Helvetica-Bold")
			.fontSize(8)
			.text("PO DETAILS", 410, metaY);
		doc
			.fillColor(dark)
			.font("Helvetica")
			.fontSize(9)
			.text(`PO Date: ${po.poDate}`, 410, metaY + 14)
			.text(`Expected: ${po.expectedDeliveryDate ?? "TBD"}`, 410, metaY + 28)
			.text(`Terms: ${po.paymentTerms}`, 410, metaY + 42)
			.text(`Currency: ${po.currency}`, 410, metaY + 56);

		// Line Items Table
		let y = 220;
		doc.rect(48, y, 499, 22).fill("#eaf1f2");
		doc
			.fillColor(dark)
			.font("Helvetica-Bold")
			.fontSize(9)
			.text("Item", 56, y + 7, { width: 200 })
			.text("SKU", 260, y + 7, { width: 85 })
			.text("Qty", 350, y + 7, { width: 45, align: "right" })
			.text("Unit Price", 400, y + 7, { width: 70, align: "right" })
			.text("Total", 475, y + 7, { width: 64, align: "right" });

		y += 28;
		doc.font("Helvetica").fontSize(9);

		for (const item of po.lineItems) {
			if (y > 720) {
				doc.addPage();
				y = 48;
			}
			doc
				.fillColor(dark)
				.text(item.itemName, 56, y, { width: 200 })
				.fillColor(muted)
				.text(item.sku ?? "—", 260, y, { width: 85 })
				.fillColor(dark)
				.text(String(item.quantity), 350, y, { width: 45, align: "right" })
				.text(formatMoney(item.unitPriceCents, po.currency), 400, y, {
					width: 70,
					align: "right",
				})
				.text(formatMoney(item.totalCents, po.currency), 475, y, {
					width: 64,
					align: "right",
				});

			y += 20;
			doc
				.moveTo(48, y - 4)
				.lineTo(547, y - 4)
				.strokeColor(border)
				.lineWidth(0.5)
				.stroke();
		}

		// Totals Summary
		y += 10;
		const summaryRows: Array<[string, number, boolean?]> = [
			["Subtotal", po.subtotalCents],
			["Shipping", po.shippingCostCents],
			["Import Duty / Taxes", po.dutyCents],
			["Other Charges", po.otherChargesCents],
			["Total PO Value", po.totalCents, true],
		];

		for (const [label, amount, bold] of summaryRows) {
			if (y > 740) {
				doc.addPage();
				y = 48;
			}
			doc
				.font(bold ? "Helvetica-Bold" : "Helvetica")
				.fontSize(bold ? 11 : 9)
				.fillColor(bold ? accent : dark)
				.text(label, 350, y, { width: 120, align: "right" })
				.text(formatMoney(amount, po.currency), 475, y, {
					width: 64,
					align: "right",
				});
			y += bold ? 22 : 16;
		}

		// Notes & Standard Terms
		if (po.supplierNotes || settings?.poStandardTerms) {
			y += 16;
			if (y > 700) {
				doc.addPage();
				y = 48;
			}
			if (po.supplierNotes) {
				doc
					.fillColor(muted)
					.font("Helvetica-Bold")
					.fontSize(8)
					.text("SUPPLIER NOTES", 48, y);
				y += 12;
				doc
					.fillColor(dark)
					.font("Helvetica")
					.fontSize(9)
					.text(po.supplierNotes, 48, y, { width: 499 });
				y += 28;
			}
			if (settings?.poStandardTerms) {
				doc
					.fillColor(muted)
					.font("Helvetica-Bold")
					.fontSize(8)
					.text("STANDARD TERMS", 48, y);
				y += 12;
				doc
					.fillColor(muted)
					.font("Helvetica")
					.fontSize(8)
					.text(settings.poStandardTerms, 48, y, { width: 499 });
			}
		}

		doc.end();
	});
}

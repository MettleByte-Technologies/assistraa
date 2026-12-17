import {
	formatPercentTwoDecimals,
	formatUsd,
	type SalesChannel,
	type StatementModel,
} from "@workspace/shared";
import PDFDocument from "pdfkit";
import { getLogoAssetPath } from "../../lib/assets";

export const PDF_FONTS = {
	regular: "Helvetica",
	bold: "Helvetica-Bold",
} as const;

export const PDF_PAGE_SIZE = "A4" as const;

export const PDF_MARGINS = {
	top: 48,
	right: 48,
	bottom: 56,
	left: 48,
} as const;

export const BRAND_TEAL = "#2c7381";
const TEXT_DARK = "#1c1c1c";
const TEXT_MUTED = "#555555";
const BORDER_SUBTLE = "#d9e1e2";
const BADGE_BG = "#eaf1f2";
const NET_PROFIT_BG = "#f2f7f8";

const WIN1252_EXTRA_CHARS = new Set([
	"€",
	"‚",
	"ƒ",
	"„",
	"…",
	"†",
	"‡",
	"ˆ",
	"‰",
	"Š",
	"‹",
	"Œ",
	"Ž",
	"‘",
	"’",
	"“",
	"”",
	"•",
	"–",
	"—",
	"˜",
	"™",
	"š",
	"›",
	"œ",
	"ž",
	"Ÿ",
]);

function isWin1252Printable(ch: string): boolean {
	const code = ch.codePointAt(0);
	if (code === undefined) return false;
	if (code >= 0x20 && code <= 0x7e) return true;
	if (code >= 0xa0 && code <= 0xff) return true;
	return WIN1252_EXTRA_CHARS.has(ch);
}

/**
 * Sanitizes user-typed text for PDFKit's built-in Windows-1252 fonts:
 * keeps printable Windows-1252 characters (including curly quotes, dashes,
 * and Latin-1 accents) and replaces unsupported characters (emoji, Hindi, etc.)
 * with "?". Never crashes or prints invisible glyphs.
 */
export function sanitizePdfText(text: string, maxLength?: number): string {
	let out = "";
	for (const ch of text) {
		if (ch === "\r" || ch === "\n" || ch === "\t") {
			out += " ";
		} else if (isWin1252Printable(ch)) {
			out += ch;
		} else {
			out += "?";
		}
	}

	const collapsed = out.replace(/\s+/g, " ").trim();
	if (maxLength !== undefined && collapsed.length > maxLength) {
		if (maxLength <= 3) return collapsed.slice(0, maxLength);
		return `${collapsed.slice(0, maxLength - 3).trimEnd()}...`;
	}
	return collapsed;
}

const MONTHS_SHORT = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
] as const;

function formatUtcDisplayDate(dateStr: string): string {
	const [yStr, mStr, dStr] = dateStr.split("-");
	const monthIdx = Number(mStr) - 1;
	const month = MONTHS_SHORT[monthIdx] ?? mStr;
	return `${dStr} ${month} ${yStr}`;
}

function formatChannelLabel(channel: SalesChannel): string {
	switch (channel) {
		case "AMAZON":
			return "Amazon";
		case "SHOPIFY":
			return "Shopify";
		case "WALMART":
			return "Walmart";
	}
}

export interface GenerateReportPdfInput {
	workspaceName: string;
	reportName: string;
	salesChannel: SalesChannel;
	dateFrom: string;
	dateTo: string;
	statement: StatementModel;
	generatedAt?: Date;
}

export async function generateReportPdfBuffer(
	input: GenerateReportPdfInput,
): Promise<Buffer> {
	const logoPath = getLogoAssetPath();
	const generatedDate = (input.generatedAt ?? new Date())
		.toISOString()
		.slice(0, 10);
	const generatedDisplay = formatUtcDisplayDate(generatedDate);
	const periodDisplay = `${formatUtcDisplayDate(input.dateFrom)} - ${formatUtcDisplayDate(input.dateTo)}`;

	return new Promise<Buffer>((resolve, reject) => {
		const doc = new PDFDocument({
			size: PDF_PAGE_SIZE,
			margins: PDF_MARGINS,
			bufferPages: true,
			info: {
				Title:
					sanitizePdfText(input.reportName, 120) || "Profit & Loss Statement",
				Author: "Assistra",
			},
		});

		const chunks: Buffer[] = [];
		doc.on("data", (chunk: Buffer) => chunks.push(chunk));
		doc.on("end", () => resolve(Buffer.concat(chunks)));
		doc.on("error", reject);

		const pageWidth = doc.page.width;
		const contentWidth = pageWidth - PDF_MARGINS.left - PDF_MARGINS.right;
		const pageBottomY = doc.page.height - PDF_MARGINS.bottom;

		const drawHeader = (): number => {
			const topY = PDF_MARGINS.top - 10;
			doc
				.font(PDF_FONTS.bold)
				.fontSize(13)
				.fillColor(BRAND_TEAL)
				.text(
					sanitizePdfText(input.workspaceName, 55),
					PDF_MARGINS.left,
					topY,
					{
						width: contentWidth - 110,
						ellipsis: true,
						lineBreak: false,
					},
				);

			doc.image(logoPath, pageWidth - PDF_MARGINS.right - 26, topY - 4, {
				height: 26,
			});

			const lineY = topY + 28;
			doc
				.moveTo(PDF_MARGINS.left, lineY)
				.lineTo(pageWidth - PDF_MARGINS.right, lineY)
				.lineWidth(1)
				.strokeColor(BORDER_SUBTLE)
				.stroke();

			return lineY + 14;
		};

		let y = drawHeader();

		const ensureSpace = (neededHeight: number) => {
			if (y + neededHeight > pageBottomY) {
				doc.addPage();
				y = drawHeader();
			}
		};

		// Title & Report Metadata
		doc
			.font(PDF_FONTS.bold)
			.fontSize(18)
			.fillColor(TEXT_DARK)
			.text("Profit & Loss Statement", PDF_MARGINS.left, y);
		y += 24;

		doc
			.font(PDF_FONTS.bold)
			.fontSize(11)
			.fillColor(TEXT_DARK)
			.text(sanitizePdfText(input.reportName, 90), PDF_MARGINS.left, y, {
				width: contentWidth,
			});
		y = doc.y + 4;

		doc
			.font(PDF_FONTS.regular)
			.fontSize(9.5)
			.fillColor(TEXT_MUTED)
			.text(
				`Platform: ${formatChannelLabel(input.salesChannel)}   |   Period: ${periodDisplay}`,
				PDF_MARGINS.left,
				y,
			);
		y += 18;

		// Status Badges Strip
		if (input.statement.statusBadges.length > 0) {
			let badgeX = PDF_MARGINS.left;
			const badgeHeight = 18;
			for (const badge of input.statement.statusBadges) {
				const text = `${sanitizePdfText(badge.label, 24)}: ${badge.count}`;
				doc.font(PDF_FONTS.regular).fontSize(8.5);
				const textWidth = doc.widthOfString(text);
				const badgeWidth = textWidth + 14;

				if (badgeX + badgeWidth > pageWidth - PDF_MARGINS.right) {
					badgeX = PDF_MARGINS.left;
					y += badgeHeight + 6;
					ensureSpace(badgeHeight + 6);
				}

				doc.roundedRect(badgeX, y, badgeWidth, badgeHeight, 4).fill(BADGE_BG);
				doc
					.fillColor(BRAND_TEAL)
					.font(PDF_FONTS.bold)
					.fontSize(8.5)
					.text(text, badgeX + 7, y + 4.5, { lineBreak: false });

				badgeX += badgeWidth + 6;
			}
			y += badgeHeight + 14;
		} else {
			y += 6;
		}

		const drawRule = () => {
			ensureSpace(12);
			doc
				.moveTo(PDF_MARGINS.left, y)
				.lineTo(pageWidth - PDF_MARGINS.right, y)
				.lineWidth(0.75)
				.strokeColor(BORDER_SUBTLE)
				.stroke();
			y += 10;
		};

		const drawSectionTitle = (title: string) => {
			// Never leave section title orphaned at the bottom of a page
			ensureSpace(44);
			doc
				.font(PDF_FONTS.bold)
				.fontSize(10.5)
				.fillColor(BRAND_TEAL)
				.text(title, PDF_MARGINS.left, y);
			y += 18;
		};

		const drawRow = (
			label: string,
			amountText: string,
			options?: { bold?: boolean; highlight?: boolean },
		) => {
			const rowHeight = options?.highlight ? 24 : 18;
			ensureSpace(rowHeight + 2);

			if (options?.highlight) {
				doc
					.roundedRect(
						PDF_MARGINS.left - 6,
						y - 3,
						contentWidth + 12,
						rowHeight,
						4,
					)
					.fill(NET_PROFIT_BG);
			}

			const font = options?.bold ? PDF_FONTS.bold : PDF_FONTS.regular;
			const fontSize = options?.highlight ? 11 : 9.5;
			const textColor = options?.highlight ? BRAND_TEAL : TEXT_DARK;

			doc
				.font(font)
				.fontSize(fontSize)
				.fillColor(textColor)
				.text(label, PDF_MARGINS.left, y + (options?.highlight ? 3 : 0), {
					width: contentWidth - 130,
					ellipsis: true,
					lineBreak: false,
				});

			doc
				.font(font)
				.fontSize(fontSize)
				.fillColor(textColor)
				.text(amountText, PDF_MARGINS.left, y + (options?.highlight ? 3 : 0), {
					width: contentWidth,
					align: "right",
					lineBreak: false,
				});

			y += rowHeight;
		};

		const { statement } = input;

		// Income
		drawSectionTitle("Income");
		drawRow("Total Sales", formatUsd(statement.income.totalSalesCents));
		drawRow("Canada Profits", formatUsd(statement.income.canadaProfitsCents));
		drawRow("Reimbursements", formatUsd(statement.income.reimbursementsCents));
		drawRow("Total Income", formatUsd(statement.income.totalIncomeCents), {
			bold: true,
		});
		y += 4;
		drawRule();

		// Costs
		drawSectionTitle("Costs");
		drawRow("Seller Fees", formatUsd(statement.costs.sellerFeeCents));
		drawRow("COGS", formatUsd(statement.costs.cogsCents));
		drawRow("Prep & Label", formatUsd(statement.costs.prepAndLabelCents));
		drawRow("Channel Inbound", formatUsd(statement.costs.channelInboundCents));
		drawRow("Shipping Cost", formatUsd(statement.costs.shippingCostCents));
		drawRow(
			"Inbound Warehouse",
			formatUsd(statement.costs.inboundWarehouseCents),
		);
		drawRow("Other Costs", formatUsd(statement.costs.otherCostsCents));
		drawRow("Total Cost", formatUsd(statement.costs.totalCostCents), {
			bold: true,
		});
		y += 4;
		drawRule();

		// Fixed Expenses
		drawSectionTitle("Fixed Expenses");
		for (const item of statement.fixedExpenses.items) {
			drawRow(
				sanitizePdfText(item.label, 80) || "Fixed Expense",
				formatUsd(item.amountCents),
			);
		}
		drawRow(
			"Fixed Expenses",
			formatUsd(statement.fixedExpenses.totalFixedExpensesCents),
			{ bold: true },
		);
		y += 4;
		drawRule();

		// Net Summary
		drawSectionTitle("Summary");
		drawRow(
			"Operating Expense",
			formatUsd(statement.summary.operatingExpenseCents),
			{ bold: true },
		);
		y += 2;
		drawRow("Net Profits", formatUsd(statement.summary.netProfitCents), {
			bold: true,
			highlight: true,
		});
		y += 4;
		const pctText =
			statement.summary.netProfitPercent === null
				? "—"
				: `${formatPercentTwoDecimals(statement.summary.netProfitPercent)}%`;
		drawRow("% Net Profits", pctText, { bold: true });

		// Stamp footers on every page
		const range = doc.bufferedPageRange();
		const totalPages = range.count;
		const footerY = doc.page.height - PDF_MARGINS.bottom + 18;
		for (let i = 0; i < totalPages; i++) {
			doc.switchToPage(range.start + i);
			doc
				.font(PDF_FONTS.regular)
				.fontSize(8.5)
				.fillColor(TEXT_MUTED)
				.text(
					`Generated by Assistra on ${generatedDisplay}`,
					PDF_MARGINS.left,
					footerY,
					{
						lineBreak: false,
					},
				);
			doc.text(`Page ${i + 1} of ${totalPages}`, PDF_MARGINS.left, footerY, {
				width: contentWidth,
				align: "right",
				lineBreak: false,
			});
		}

		doc.end();
	});
}

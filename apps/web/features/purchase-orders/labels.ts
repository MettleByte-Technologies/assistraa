import type {
	InvoiceDueDays,
	InvoiceTemplateStyle,
	PoCountryCode,
	PoCurrency,
	PoDeliveryType,
	PoPaymentMethod,
	PoPaymentTerm,
	PoShippingMethod,
	PurchaseOrderStatus,
	ReconStatus,
} from "@workspace/shared";

export const PO_CURRENCY_LABELS: Record<PoCurrency, string> = {
	USD: "USD - US Dollar",
	CNY: "CNY - Chinese Yuan",
	EUR: "EUR - Euro",
};

export const PO_COUNTRY_LABELS: Record<PoCountryCode, string> = {
	US: "United States",
	CA: "Canada",
	GB: "United Kingdom",
	AU: "Australia",
};

export const PO_PAYMENT_TERM_LABELS: Record<PoPaymentTerm, string> = {
	NET_15: "Net 15",
	NET_30: "Net 30 — On Invoice",
	NET_45: "Net 45",
	NET_60: "Net 60",
	FIFTY_UPFRONT_FIFTY_DELIVERY: "50% Upfront, 50% on Delivery",
	CASH_ON_DELIVERY: "Cash on Delivery",
	PREPAID_100: "Prepaid (100% Upfront)",
	AS_PER_AGREEMENT: "As per agreement",
};

export const PO_PAYMENT_METHOD_LABELS: Record<PoPaymentMethod, string> = {
	BANK_TRANSFER: "Bank Transfer",
	WIRE: "Wire",
	ACH: "ACH",
	CREDIT_CARD: "Credit Card",
	PAYPAL: "PayPal",
	CHEQUE: "Cheque",
	LETTER_OF_CREDIT: "Letter of Credit",
};

export const PO_DELIVERY_TYPE_LABELS: Record<PoDeliveryType, string> = {
	FBA: "FBA (Fulfilled by Amazon)",
	WFS: "WFS (Walmart Fulfillment)",
	WAREHOUSE: "Warehouse",
};

export const PO_SHIPPING_METHOD_LABELS: Record<PoShippingMethod, string> = {
	EXPRESS_COURIER: "Express Courier",
	SEA_FREIGHT: "Sea Freight",
	AIR_FREIGHT: "Air Freight",
};

export const INVOICE_DUE_DAYS_LABELS: Record<InvoiceDueDays, string> = {
	DUE_ON_RECEIPT: "Due on receipt",
	DAYS_7: "7 days",
	DAYS_14: "14 days",
	DAYS_30: "30 days",
	DAYS_45: "45 days",
	DAYS_60: "60 days",
};

export const INVOICE_TEMPLATE_STYLE_LABELS: Record<
	InvoiceTemplateStyle,
	string
> = {
	MODERN_TEAL: "Modern (Teal)",
	MINIMAL_BW: "Minimal (Black & White)",
	BOLD_YELLOW: "Bold (Yellow accent)",
};

export const PO_STATUS_LABELS: Record<PurchaseOrderStatus, string> = {
	DRAFT: "Draft",
	SENT: "Sent",
	CONFIRMED: "Confirmed",
	PAID: "Paid",
};

export const RECON_STATUS_LABELS: Record<ReconStatus, string> = {
	MATCHED: "Matched",
	VARIANCE: "Variance",
	AWAITING: "Awaiting",
	DISPUTED: "Disputed",
};

export function formatPoCurrency(cents: number, currency: PoCurrency): string {
	return new Intl.NumberFormat("en-US", {
		style: "currency",
		currency,
	}).format(cents / 100);
}

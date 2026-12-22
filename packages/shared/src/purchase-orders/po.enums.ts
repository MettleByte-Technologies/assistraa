import { z } from "zod";

export const poCurrencyValues = ["USD", "CNY", "EUR"] as const;
export type PoCurrency = (typeof poCurrencyValues)[number];
export const poCurrencySchema = z.enum(poCurrencyValues);

export const poCountryValues = ["US", "CA", "GB", "AU"] as const;
export type PoCountryCode = (typeof poCountryValues)[number];
export const poCountrySchema = z.enum(poCountryValues);

export const poPaymentTermValues = [
	"NET_15",
	"NET_30",
	"NET_45",
	"NET_60",
	"FIFTY_UPFRONT_FIFTY_DELIVERY",
	"CASH_ON_DELIVERY",
	"PREPAID_100",
	"AS_PER_AGREEMENT",
] as const;
export type PoPaymentTerm = (typeof poPaymentTermValues)[number];
export const poPaymentTermSchema = z.enum(poPaymentTermValues);

export const poPaymentMethodValues = [
	"BANK_TRANSFER",
	"WIRE",
	"ACH",
	"CREDIT_CARD",
	"PAYPAL",
	"CHEQUE",
	"LETTER_OF_CREDIT",
] as const;
export type PoPaymentMethod = (typeof poPaymentMethodValues)[number];
export const poPaymentMethodSchema = z.enum(poPaymentMethodValues);

export const poDeliveryTypeValues = ["FBA", "WFS", "WAREHOUSE"] as const;
export type PoDeliveryType = (typeof poDeliveryTypeValues)[number];
export const poDeliveryTypeSchema = z.enum(poDeliveryTypeValues);

export const poShippingMethodValues = [
	"EXPRESS_COURIER",
	"SEA_FREIGHT",
	"AIR_FREIGHT",
] as const;
export type PoShippingMethod = (typeof poShippingMethodValues)[number];
export const poShippingMethodSchema = z.enum(poShippingMethodValues);

export const invoiceTemplateStyleValues = [
	"MODERN_TEAL",
	"MINIMAL_BW",
	"BOLD_YELLOW",
] as const;
export type InvoiceTemplateStyle = (typeof invoiceTemplateStyleValues)[number];
export const invoiceTemplateStyleSchema = z.enum(invoiceTemplateStyleValues);

export const invoiceDueDaysValues = [
	"DUE_ON_RECEIPT",
	"DAYS_7",
	"DAYS_14",
	"DAYS_30",
	"DAYS_45",
	"DAYS_60",
] as const;
export type InvoiceDueDays = (typeof invoiceDueDaysValues)[number];
export const invoiceDueDaysSchema = z.enum(invoiceDueDaysValues);

export const purchaseOrderStatusValues = [
	"DRAFT",
	"SENT",
	"CONFIRMED",
	"PAID",
] as const;
export type PurchaseOrderStatus = (typeof purchaseOrderStatusValues)[number];
export const purchaseOrderStatusSchema = z.enum(purchaseOrderStatusValues);

export const reconStatusValues = [
	"MATCHED",
	"VARIANCE",
	"AWAITING",
	"DISPUTED",
] as const;
export type ReconStatus = (typeof reconStatusValues)[number];
export const reconStatusSchema = z.enum(reconStatusValues);

export const supplierStatusFilterValues = ["ACTIVE", "INACTIVE"] as const;
export type SupplierStatusFilter = (typeof supplierStatusFilterValues)[number];
export const supplierStatusFilterSchema = z.enum(supplierStatusFilterValues);

import { z } from "zod";
import { paginationQuerySchema } from "../api/pagination";
import {
	moneyCentsSchema,
	normalizeLookupName,
} from "../ecommerce/ecommerce.schema";
import {
	type InvoiceDueDays,
	type InvoiceTemplateStyle,
	invoiceDueDaysSchema,
	invoiceTemplateStyleSchema,
	type PoCountryCode,
	type PoCurrency,
	type PoDeliveryType,
	type PoPaymentMethod,
	type PoPaymentTerm,
	type PoShippingMethod,
	type PurchaseOrderStatus,
	poCountrySchema,
	poCurrencySchema,
	poDeliveryTypeSchema,
	poPaymentMethodSchema,
	poPaymentTermSchema,
	poShippingMethodSchema,
	purchaseOrderStatusSchema,
	type ReconStatus,
	reconStatusSchema,
	supplierStatusFilterSchema,
} from "./po.enums";

const PHONE_REGEX = /^[0-9+\-() ]+$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function emptyStringToUndefined(val: unknown): unknown {
	if (typeof val === "string") {
		const trimmed = val.trim();
		return trimmed.length === 0 ? undefined : trimmed;
	}
	return val;
}

function emptyOrNullToNull(val: unknown): unknown {
	if (val === null) {
		return null;
	}
	if (typeof val === "string") {
		const trimmed = val.trim();
		return trimmed.length === 0 ? null : trimmed;
	}
	return val;
}

function optionalStringCreate(max: number) {
	return z.preprocess(emptyStringToUndefined, z.string().max(max).optional());
}

function optionalStringUpdate(max: number) {
	return z.preprocess(
		emptyOrNullToNull,
		z.string().max(max).nullable().optional(),
	);
}

function optionalEmailUpdate() {
	return z.preprocess(
		emptyOrNullToNull,
		z
			.email()
			.max(254)
			.transform((s) => s.toLowerCase())
			.nullable()
			.optional(),
	);
}

function optionalUrlCreate() {
	return z.preprocess(emptyStringToUndefined, z.url().max(500).optional());
}

function optionalUrlUpdate() {
	return z.preprocess(
		emptyOrNullToNull,
		z.url().max(500).nullable().optional(),
	);
}

function optionalPhoneCreate() {
	return z.preprocess(
		emptyStringToUndefined,
		z
			.string()
			.max(30)
			.regex(PHONE_REGEX, "Phone may contain digits, spaces, and + - ( ) only")
			.optional(),
	);
}

function optionalPhoneUpdate() {
	return z.preprocess(
		emptyOrNullToNull,
		z
			.string()
			.max(30)
			.regex(PHONE_REGEX, "Phone may contain digits, spaces, and + - ( ) only")
			.nullable()
			.optional(),
	);
}

function commaSeparatedEmailsSchema(maxLength = 1000) {
	return z
		.string()
		.trim()
		.max(maxLength)
		.refine(
			(val) => {
				if (val.length === 0) return true;
				const parts = val
					.split(",")
					.map((p) => p.trim())
					.filter(Boolean);
				return parts.every((p) => z.email().safeParse(p).success);
			},
			{ message: "Must be valid comma-separated email addresses" },
		);
}

// ============================================================================
// Suppliers
// ============================================================================

export const supplierIdParamSchema = z.object({
	id: z.uuid(),
});

export const createSupplierSchema = z.object({
	name: z
		.string()
		.transform(normalizeLookupName)
		.pipe(z.string().min(1).max(150)),
	code: z.string().trim().min(1).max(50),
	email: z
		.email()
		.max(254)
		.transform((s) => s.toLowerCase()),
	taxId: optionalStringCreate(60),
	phone: z
		.string()
		.trim()
		.min(1)
		.max(30)
		.regex(PHONE_REGEX, "Phone may contain digits, spaces, and + - ( ) only"),
	website: optionalUrlCreate(),
	city: optionalStringCreate(100),
	zipCode: optionalStringCreate(20),
	country: poCountrySchema.default("US"),
	state: optionalStringCreate(100),
	fullAddress: optionalStringCreate(500),
	currency: poCurrencySchema.default("USD"),
	paymentTerms: poPaymentTermSchema.optional(),
	defaultPaymentMethod: poPaymentMethodSchema.optional(),
	leadTimeDays: z.number().int().min(0).max(3650).optional(),
	minOrderAmountCents: moneyCentsSchema.optional(),
	preferredDeliveryType: poDeliveryTypeSchema.optional(),
	defaultWarehouseId: z.uuid().optional(),
	internalNotes: optionalStringCreate(2000),
	isActive: z.boolean().default(true),
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export const updateSupplierSchema = z
	.object({
		name: z
			.string()
			.transform(normalizeLookupName)
			.pipe(z.string().min(1).max(150))
			.optional(),
		code: z.string().trim().min(1).max(50).optional(),
		email: z
			.email()
			.max(254)
			.transform((s) => s.toLowerCase())
			.optional(),
		taxId: optionalStringUpdate(60),
		phone: z
			.string()
			.trim()
			.min(1)
			.max(30)
			.regex(PHONE_REGEX, "Phone may contain digits, spaces, and + - ( ) only")
			.optional(),
		website: optionalUrlUpdate(),
		city: optionalStringUpdate(100),
		zipCode: optionalStringUpdate(20),
		country: poCountrySchema.optional(),
		state: optionalStringUpdate(100),
		fullAddress: optionalStringUpdate(500),
		currency: poCurrencySchema.optional(),
		paymentTerms: poPaymentTermSchema.nullable().optional(),
		defaultPaymentMethod: poPaymentMethodSchema.nullable().optional(),
		leadTimeDays: z.number().int().min(0).max(3650).nullable().optional(),
		minOrderAmountCents: moneyCentsSchema.nullable().optional(),
		preferredDeliveryType: poDeliveryTypeSchema.nullable().optional(),
		defaultWarehouseId: z.uuid().nullable().optional(),
		internalNotes: optionalStringUpdate(2000),
		isActive: z.boolean().optional(),
	})
	.refine((obj) => Object.keys(obj).length > 0, {
		message: "At least one field must be provided for update",
	});

export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

export const supplierListQuerySchema = paginationQuerySchema.extend({
	search: z.string().trim().max(100).optional(),
	status: supplierStatusFilterSchema.optional(),
	sortBy: z.enum(["name", "createdAt"]).default("name"),
	sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

export type SupplierListQuery = z.infer<typeof supplierListQuerySchema>;

export interface SupplierDto {
	id: string;
	workspaceId: string;
	name: string;
	code: string;
	email: string;
	taxId: string | null;
	phone: string;
	website: string | null;
	city: string | null;
	zipCode: string | null;
	country: PoCountryCode;
	state: string | null;
	fullAddress: string | null;
	currency: PoCurrency;
	paymentTerms: PoPaymentTerm | null;
	defaultPaymentMethod: PoPaymentMethod | null;
	leadTimeDays: number | null;
	minOrderAmountCents: number | null;
	preferredDeliveryType: PoDeliveryType | null;
	defaultWarehouseId: string | null;
	defaultWarehouseName: string | null;
	internalNotes: string | null;
	isActive: boolean;
	createdById: string;
	createdAt: string;
	updatedAt: string;
}

// ============================================================================
// PO Items
// ============================================================================

export const poItemIdParamSchema = z.object({
	id: z.uuid(),
});

export const createPoItemSchema = z.object({
	name: z
		.string()
		.transform(normalizeLookupName)
		.pipe(z.string().min(1).max(200)),
	brandId: z.uuid(),
	sku: optionalStringCreate(100),
	itemCode: z.string().trim().min(1).max(100),
	cogsCents: moneyCentsSchema,
	msrpCents: moneyCentsSchema.optional(),
	packSize: z.number().int().min(1).max(100_000).optional(),
});

export type CreatePoItemInput = z.infer<typeof createPoItemSchema>;

export const updatePoItemSchema = z
	.object({
		name: z
			.string()
			.transform(normalizeLookupName)
			.pipe(z.string().min(1).max(200))
			.optional(),
		brandId: z.uuid().optional(),
		sku: optionalStringUpdate(100),
		itemCode: z.string().trim().min(1).max(100).optional(),
		cogsCents: moneyCentsSchema.optional(),
		msrpCents: moneyCentsSchema.nullable().optional(),
		packSize: z.number().int().min(1).max(100_000).nullable().optional(),
	})
	.refine((obj) => Object.keys(obj).length > 0, {
		message: "At least one field must be provided for update",
	});

export type UpdatePoItemInput = z.infer<typeof updatePoItemSchema>;

export const poItemListQuerySchema = paginationQuerySchema.extend({
	search: z.string().trim().max(100).optional(),
	brandId: z.uuid().optional(),
	sortBy: z.enum(["name", "cogsCents", "createdAt"]).default("name"),
	sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

export type PoItemListQuery = z.infer<typeof poItemListQuerySchema>;

export interface PoItemDto {
	id: string;
	workspaceId: string;
	name: string;
	brandId: string;
	brandName: string;
	sku: string | null;
	itemCode: string;
	cogsCents: number;
	msrpCents: number | null;
	packSize: number | null;
	createdById: string;
	createdAt: string;
	updatedAt: string;
}

// ============================================================================
// PO & Invoice Settings
// ============================================================================

export const upsertPoSettingsSchema = z.object({
	logoAssetId: z.uuid().nullable().optional(),
	companyName: z.string().trim().min(1).max(200),
	tradingName: optionalStringUpdate(200),
	addressLine: z.string().trim().min(1).max(300),
	city: optionalStringUpdate(100),
	state: optionalStringUpdate(100),
	zipCode: optionalStringUpdate(20),
	country: poCountrySchema.nullable().optional(),
	phone: optionalPhoneUpdate(),
	website: optionalUrlUpdate(),
	taxId: optionalStringUpdate(60),
	vatNumber: optionalStringUpdate(60),
	poSenderEmail: z
		.email()
		.max(254)
		.transform((s) => s.toLowerCase()),
	invoiceSenderEmail: optionalEmailUpdate(),
	invoiceScanEmail: optionalEmailUpdate(),
	ccTeamPo: z.preprocess(
		emptyOrNullToNull,
		commaSeparatedEmailsSchema().nullable().optional(),
	),
	ccTeamInvoice: z.preprocess(
		emptyOrNullToNull,
		commaSeparatedEmailsSchema().nullable().optional(),
	),
	bccAll: z.preprocess(
		emptyOrNullToNull,
		commaSeparatedEmailsSchema().nullable().optional(),
	),
	poPrefix: optionalStringUpdate(20),
	nextPoNumber: z.number().int().min(1).max(999_999_999).default(1),
	defaultPaymentTerms: poPaymentTermSchema.nullable().optional(),
	defaultCurrency: poCurrencySchema.default("USD"),
	invoicePrefix: optionalStringUpdate(20),
	nextInvoiceNumber: z.number().int().min(1).max(999_999_999).default(1),
	defaultDueDays: invoiceDueDaysSchema.nullable().optional(),
	defaultInvoiceCurrency: poCurrencySchema.nullable().optional(),
	defaultTaxRateBps: z.number().int().min(0).max(10_000).nullable().optional(),
	invoiceTemplateStyle: invoiceTemplateStyleSchema.default("MODERN_TEAL"),
	bankName: optionalStringUpdate(150),
	accountName: optionalStringUpdate(150),
	accountNumber: optionalStringUpdate(100),
	routingNumber: optionalStringUpdate(50),
	swiftBic: optionalStringUpdate(50),
	iban: optionalStringUpdate(60),
	onlinePaymentUrl: optionalUrlUpdate(),
	poStandardTerms: optionalStringUpdate(5000),
	invoiceStandardNotes: optionalStringUpdate(5000),
	latePaymentPolicy: optionalStringUpdate(1000),
});

export type UpsertPoSettingsInput = z.infer<typeof upsertPoSettingsSchema>;

export interface PoSettingsDto {
	id: string;
	workspaceId: string;
	logoAssetId: string | null;
	logoUrl: string | null;
	companyName: string;
	tradingName: string | null;
	addressLine: string;
	city: string | null;
	state: string | null;
	zipCode: string | null;
	country: PoCountryCode | null;
	phone: string | null;
	website: string | null;
	taxId: string | null;
	vatNumber: string | null;
	poSenderEmail: string;
	invoiceSenderEmail: string | null;
	invoiceScanEmail: string | null;
	ccTeamPo: string | null;
	ccTeamInvoice: string | null;
	bccAll: string | null;
	poPrefix: string | null;
	nextPoNumber: number;
	defaultPaymentTerms: PoPaymentTerm | null;
	defaultCurrency: PoCurrency;
	invoicePrefix: string | null;
	nextInvoiceNumber: number;
	defaultDueDays: InvoiceDueDays | null;
	defaultInvoiceCurrency: PoCurrency | null;
	defaultTaxRateBps: number | null;
	invoiceTemplateStyle: InvoiceTemplateStyle;
	bankName: string | null;
	accountName: string | null;
	accountNumber: string | null;
	routingNumber: string | null;
	swiftBic: string | null;
	iban: string | null;
	onlinePaymentUrl: string | null;
	poStandardTerms: string | null;
	invoiceStandardNotes: string | null;
	latePaymentPolicy: string | null;
	updatedAt: string;
}

// ============================================================================
// Purchase Orders
// ============================================================================

export const purchaseOrderIdParamSchema = z.object({
	id: z.uuid(),
});

export const poLineItemInputSchema = z.object({
	poItemId: z.uuid().nullable().optional(),
	itemName: z.string().trim().min(1).max(200),
	sku: optionalStringCreate(100),
	quantity: z.number().int().min(1).max(1_000_000),
	unitPriceCents: moneyCentsSchema,
});

export type PoLineItemInput = z.infer<typeof poLineItemInputSchema>;

export const poAttachmentInputSchema = z.object({
	mediaAssetId: z.uuid(),
	fileName: z.string().trim().min(1).max(255),
});

export type PoAttachmentInput = z.infer<typeof poAttachmentInputSchema>;

export const createPurchaseOrderSchema = z.object({
	supplierId: z.uuid(),
	supplierEmail: commaSeparatedEmailsSchema(500).optional().default(""),
	supplierContact: optionalPhoneCreate(),
	warehouseId: z.uuid(),
	deliveryAddress: z.string().trim().min(1).max(500),
	poDate: z.string().regex(ISO_DATE_REGEX, "Invalid YYYY-MM-DD date"),
	expectedDeliveryDate: z
		.string()
		.regex(ISO_DATE_REGEX, "Invalid YYYY-MM-DD date")
		.nullable()
		.optional(),
	internalNotes: optionalStringCreate(5000),
	supplierNotes: optionalStringCreate(5000),
	lineItems: z
		.array(poLineItemInputSchema)
		.min(1, "At least one line item is required")
		.max(500),
	attachments: z.array(poAttachmentInputSchema).max(20).optional().default([]),
	shippingCostCents: moneyCentsSchema.default(0),
	shippingMethod: poShippingMethodSchema.nullable().optional(),
	dutyCents: moneyCentsSchema.default(0),
	otherChargesCents: moneyCentsSchema.default(0),
	paymentTerms: poPaymentTermSchema,
	paymentMethod: poPaymentMethodSchema,
	paymentDueDate: z
		.string()
		.regex(ISO_DATE_REGEX, "Invalid YYYY-MM-DD date")
		.nullable()
		.optional(),
	currency: poCurrencySchema.default("USD"),
	action: z.enum(["DRAFT", "SEND"]).default("DRAFT"),
});

export type CreatePurchaseOrderInput = z.infer<
	typeof createPurchaseOrderSchema
>;

export const updatePurchaseOrderSchema = createPurchaseOrderSchema
	.omit({ action: true })
	.partial()
	.extend({
		status: purchaseOrderStatusSchema.optional(),
		reconStatus: reconStatusSchema.optional(),
	})
	.refine((obj) => Object.keys(obj).length > 0, {
		message: "At least one field must be provided for update",
	});

export type UpdatePurchaseOrderInput = z.infer<
	typeof updatePurchaseOrderSchema
>;

export const purchaseOrderListQuerySchema = paginationQuerySchema.extend({
	search: z.string().trim().max(100).optional(),
	status: purchaseOrderStatusSchema.optional(),
	dateFrom: z.string().regex(ISO_DATE_REGEX).optional(),
	dateTo: z.string().regex(ISO_DATE_REGEX).optional(),
	sortBy: z
		.enum(["poNumber", "poDate", "totalCents", "createdAt"])
		.default("createdAt"),
	sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type PurchaseOrderListQuery = z.infer<
	typeof purchaseOrderListQuerySchema
>;

export const exportPurchaseOrdersCsvSchema = z.object({
	ids: z.array(z.uuid()).min(1).max(1000),
});

export type ExportPurchaseOrdersCsvInput = z.infer<
	typeof exportPurchaseOrdersCsvSchema
>;

export interface PurchaseOrderLineItemDto {
	id: string;
	poItemId: string | null;
	itemName: string;
	sku: string | null;
	quantity: number;
	unitPriceCents: number;
	totalCents: number;
	position: number;
}

export interface PurchaseOrderAttachmentDto {
	id: string;
	mediaAssetId: string;
	fileName: string;
	url: string | null;
}

export interface PurchaseOrderListItemDto {
	id: string;
	workspaceId: string;
	poNumber: string;
	supplierId: string;
	supplierName: string;
	warehouseId: string;
	warehouseName: string;
	poDate: string;
	expectedDeliveryDate: string | null;
	subtotalCents: number;
	totalCents: number;
	invoiceAmountCents: number;
	paidAmountCents: number;
	reconStatus: ReconStatus;
	status: PurchaseOrderStatus;
	currency: PoCurrency;
	totalUnits: number;
	createdAt: string;
	updatedAt: string;
}

export interface PurchaseOrderDetailDto extends PurchaseOrderListItemDto {
	supplierEmail: string | null;
	supplierContact: string | null;
	deliveryAddress: string;
	internalNotes: string | null;
	supplierNotes: string | null;
	shippingCostCents: number;
	shippingMethod: PoShippingMethod | null;
	dutyCents: number;
	otherChargesCents: number;
	paymentTerms: PoPaymentTerm;
	paymentMethod: PoPaymentMethod;
	paymentDueDate: string | null;
	sentAt: string | null;
	lineItems: PurchaseOrderLineItemDto[];
	attachments: PurchaseOrderAttachmentDto[];
}

export interface PurchaseOrderKpiDto {
	totalPosThisQuarter: number;
	totalValueThisMonthCents: number;
	totalValueLastMonthCents: number;
	valueChangePercent: number | null;
	awaitingInvoiceCount: number;
	unpaidAmountCents: number;
	unpaidCount: number;
	inboundUnits: number;
	pendingShipmentsCount: number;
}

export interface PurchaseOrderListResponseDto {
	items: PurchaseOrderListItemDto[];
	page: number;
	pageSize: number;
	total: number;
	kpis: PurchaseOrderKpiDto;
	hasSettings: boolean;
}

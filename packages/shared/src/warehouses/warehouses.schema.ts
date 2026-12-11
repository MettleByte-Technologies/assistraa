import { z } from "zod";
import { paginationQuerySchema } from "../api/pagination";
import { normalizeLookupName } from "../ecommerce/ecommerce.schema";
import {
	type CountryCode,
	countryCodeSchema,
	type WarehouseStatus,
	warehouseStatusSchema,
} from "./warehouses.enums";

const PHONE_REGEX = /^[0-9+\-() ]+$/;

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

const requiredNameSchema = z
	.string()
	.transform(normalizeLookupName)
	.pipe(z.string().min(1).max(100));

const requiredS2CodeSchema = z.string().trim().min(1).max(50);
const requiredAddress1Schema = z.string().trim().min(1).max(200);
const requiredCitySchema = z.string().trim().min(1).max(100);
const requiredStateSchema = z.string().trim().min(1).max(100);
const requiredPinCodeSchema = z.string().trim().min(1).max(20);

const optionalEmailCreateSchema = z.preprocess(
	emptyStringToUndefined,
	z
		.email()
		.max(254)
		.transform((s) => s.toLowerCase())
		.optional(),
);

const optionalPhoneCreateSchema = z.preprocess(
	emptyStringToUndefined,
	z
		.string()
		.max(30)
		.regex(PHONE_REGEX, "Phone may contain digits, spaces, and + - ( ) only")
		.optional(),
);

const optionalContactCreateSchema = z.preprocess(
	emptyStringToUndefined,
	z.string().max(100).optional(),
);

const optionalAddressLineCreateSchema = z.preprocess(
	emptyStringToUndefined,
	z.string().max(200).optional(),
);

const optionalEmailUpdateSchema = z.preprocess(
	emptyOrNullToNull,
	z
		.email()
		.max(254)
		.transform((s) => s.toLowerCase())
		.nullable()
		.optional(),
);

const optionalPhoneUpdateSchema = z.preprocess(
	emptyOrNullToNull,
	z
		.string()
		.max(30)
		.regex(PHONE_REGEX, "Phone may contain digits, spaces, and + - ( ) only")
		.nullable()
		.optional(),
);

const optionalContactUpdateSchema = z.preprocess(
	emptyOrNullToNull,
	z.string().max(100).nullable().optional(),
);

const optionalAddressLineUpdateSchema = z.preprocess(
	emptyOrNullToNull,
	z.string().max(200).nullable().optional(),
);

export const createWarehouseSchema = z.object({
	name: requiredNameSchema,
	s2Code: requiredS2CodeSchema,
	email: optionalEmailCreateSchema,
	phone: optionalPhoneCreateSchema,
	contactPerson: optionalContactCreateSchema,
	address1: requiredAddress1Schema,
	address2: optionalAddressLineCreateSchema,
	address3: optionalAddressLineCreateSchema,
	pinCode: requiredPinCodeSchema,
	city: requiredCitySchema,
	state: requiredStateSchema,
	country: countryCodeSchema,
	status: warehouseStatusSchema.default("ACTIVE"),
});

export const updateWarehouseSchema = z
	.object({
		name: requiredNameSchema.optional(),
		s2Code: requiredS2CodeSchema.optional(),
		email: optionalEmailUpdateSchema,
		phone: optionalPhoneUpdateSchema,
		contactPerson: optionalContactUpdateSchema,
		address1: requiredAddress1Schema.optional(),
		address2: optionalAddressLineUpdateSchema,
		address3: optionalAddressLineUpdateSchema,
		pinCode: requiredPinCodeSchema.optional(),
		city: requiredCitySchema.optional(),
		state: requiredStateSchema.optional(),
		country: countryCodeSchema.optional(),
		status: warehouseStatusSchema.optional(),
	})
	.refine((data) => Object.values(data).some((v) => v !== undefined), {
		message: "At least one field must be provided",
	});

export const warehouseIdParamSchema = z.object({
	id: z.uuid(),
});

export const WAREHOUSE_SORT_FIELDS = ["name", "address1", "status"] as const;
export const warehouseSortFieldSchema = z.enum(WAREHOUSE_SORT_FIELDS);
export type WarehouseSortField = z.infer<typeof warehouseSortFieldSchema>;

export const SORT_ORDERS = ["asc", "desc"] as const;
export const sortOrderSchema = z.enum(SORT_ORDERS);
export type SortOrder = z.infer<typeof sortOrderSchema>;

export const warehouseListQuerySchema = paginationQuerySchema.extend({
	search: z.preprocess(
		emptyStringToUndefined,
		z.string().trim().max(100).optional(),
	),
	status: z.preprocess(
		emptyStringToUndefined,
		warehouseStatusSchema.optional(),
	),
	sortBy: z.preprocess(
		emptyStringToUndefined,
		warehouseSortFieldSchema.default("name"),
	),
	sortOrder: z.preprocess(
		emptyStringToUndefined,
		sortOrderSchema.default("asc"),
	),
});

export interface WarehouseDto {
	id: string;
	workspaceId: string;
	name: string;
	s2Code: string;
	email: string | null;
	phone: string | null;
	contactPerson: string | null;
	address1: string;
	address2: string | null;
	address3: string | null;
	pinCode: string;
	city: string;
	state: string;
	country: CountryCode;
	status: WarehouseStatus;
	createdById: string;
	createdAt: string;
	updatedAt: string;
}

export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;
export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;
export type WarehouseIdParam = z.infer<typeof warehouseIdParamSchema>;
export type WarehouseListQuery = z.infer<typeof warehouseListQuerySchema>;

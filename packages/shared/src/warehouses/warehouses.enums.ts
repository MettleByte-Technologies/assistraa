import { z } from "zod";

export const WAREHOUSE_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export const warehouseStatusSchema = z.enum(WAREHOUSE_STATUSES);
export type WarehouseStatus = z.infer<typeof warehouseStatusSchema>;

export const COUNTRIES = [{ value: "US", label: "USA" }] as const;
export const COUNTRY_CODES = ["US"] as const;
export const countryCodeSchema = z.enum(COUNTRY_CODES);
export type CountryCode = z.infer<typeof countryCodeSchema>;

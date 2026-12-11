import {
	COUNTRIES,
	type CountryCode,
	type WarehouseStatus,
} from "@workspace/shared";

export const WAREHOUSE_STATUS_LABELS: Record<WarehouseStatus, string> = {
	ACTIVE: "Active",
	INACTIVE: "Inactive",
};

export const COUNTRY_LABELS: Record<CountryCode, string> = Object.fromEntries(
	COUNTRIES.map((c) => [c.value, c.label]),
) as Record<CountryCode, string>;

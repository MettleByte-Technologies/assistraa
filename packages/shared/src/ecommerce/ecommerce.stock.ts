import {
	STOCK_STATUS_RANGES,
	STOCK_STATUSES,
	type StockStatus,
} from "./ecommerce.enums";

/**
 * Returns all matching stock statuses for a non-negative integer total stock.
 * Statuses overlap intentionally (e.g. 5 units is both LOW_STOCK and IN_STOCK).
 */
export function getStockStatuses(totalStock: number): StockStatus[] {
	if (!Number.isInteger(totalStock) || totalStock < 0) {
		throw new RangeError("totalStock must be a non-negative integer");
	}

	return STOCK_STATUSES.filter((status) => {
		const range = STOCK_STATUS_RANGES[status];
		const meetsMin = totalStock >= range.min;
		const meetsMax = range.max === null || totalStock <= range.max;
		return meetsMin && meetsMax;
	});
}

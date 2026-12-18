import { calculateInventoryValue } from "../ecommerce/ecommerce.margin";
import type {
	InventoryRowDto,
	InventoryStockEntry,
	UpdateInventoryInput,
} from "./inventory.schema";

/**
 * Builds a warehouse-id -> quantity map containing every warehouse (0 when it
 * has no saved stock row), so table cells and CSV columns are always complete.
 */
export function zeroFilledStockMap(
	warehouseIds: readonly string[],
	entries: readonly InventoryStockEntry[],
): Record<string, number> {
	const quantities = new Map(
		entries.map((entry) => [entry.warehouseId, entry.quantity]),
	);
	return Object.fromEntries(
		warehouseIds.map((warehouseId) => [
			warehouseId,
			quantities.get(warehouseId) ?? 0,
		]),
	);
}

export function sumStock(stocks: Record<string, number>): number {
	let total = 0;
	for (const quantity of Object.values(stocks)) {
		total += quantity;
	}
	return total;
}

/**
 * Applies saved stock inputs to a row and recomputes total stock and inventory
 * value with the same pure functions the API uses. Only provided fields change,
 * so a late save response can never overwrite a newer edit to another warehouse.
 */
export function applyInventoryStock(
	row: InventoryRowDto,
	input: UpdateInventoryInput,
): InventoryRowDto {
	const stocks = { ...row.stocks };
	for (const entry of input.stocks ?? []) {
		stocks[entry.warehouseId] = entry.quantity;
	}
	const totalStock = sumStock(stocks);

	return {
		...row,
		...(input.fulfillment !== undefined
			? { fulfillment: input.fulfillment }
			: {}),
		stocks,
		totalStock,
		value: calculateInventoryValue(row.salesPrice, totalStock),
	};
}

import { stockQuantitySchema } from "@workspace/shared";

/**
 * Parses a stock input draft: an empty string means 0, otherwise it must be a
 * whole number within `stockQuantitySchema` bounds. Throws RangeError on
 * invalid input so callers can show a message.
 */
export function parseStockInput(value: string): number {
	const trimmed = value.trim();
	if (trimmed.length === 0) return 0;
	if (!/^\d+$/.test(trimmed)) {
		throw new RangeError("Stock must be a whole number");
	}
	const parsed = stockQuantitySchema.safeParse(Number(trimmed));
	if (!parsed.success) {
		throw new RangeError("Stock is too large");
	}
	return parsed.data;
}

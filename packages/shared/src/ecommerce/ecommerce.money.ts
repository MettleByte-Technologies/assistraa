import { moneyCentsSchema } from "./ecommerce.schema";

const MONEY_STRING_REGEX = /^\d+(\.\d{1,2})?$/;

const usdFormatter = new Intl.NumberFormat("en-US", {
	style: "currency",
	currency: "USD",
});

/**
 * Parses a non-negative USD string (up to 2 decimal places) into integer cents
 * using pure string parsing without float multiplication.
 */
export function parseMoneyToCents(raw: string): number {
	const trimmed = raw.trim();
	if (!MONEY_STRING_REGEX.test(trimmed)) {
		throw new Error(`Invalid money string: "${raw}"`);
	}

	const [wholePart, fracPart = ""] = trimmed.split(".");
	const paddedCents = fracPart.padEnd(2, "0");
	const cents = Number(wholePart) * 100 + Number(paddedCents);

	if (!Number.isSafeInteger(cents)) {
		throw new RangeError(`Money amount exceeds safe integer cents: "${raw}"`);
	}

	return cents;
}

/** Formats integer USD cents (e.g. 1234 -> "$12.34"). */
export function formatCents(cents: number): string {
	if (!Number.isInteger(cents)) {
		throw new RangeError("cents must be an integer");
	}
	return usdFormatter.format(cents / 100);
}

/** Formats integer cents for a money input (e.g. 1234 -> "12.34"). */
export function formatCostCentsForInput(cents: number): string {
	return (cents / 100).toFixed(2);
}

const PLAIN_COST_REGEX = /^\d+(\.\d{1,2})?$/;
const GROUPED_COST_REGEX = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/;

/**
 * Parses a cost cell string into integer cents.
 * Accepts blank (0), plain non-negative decimals (up to 2 places), or valid
 * 3-digit comma thousands groups (e.g. "1,234.50"). Rejects invalid commas,
 * leading/trailing dots (".5", "5."), negatives, exponents, currency symbols,
 * and values above MAX_MONEY_CENTS.
 */
export function parseCostInput(raw: string): number {
	const trimmed = raw.trim();
	if (trimmed.length === 0) {
		return 0;
	}

	if (!PLAIN_COST_REGEX.test(trimmed) && !GROUPED_COST_REGEX.test(trimmed)) {
		throw new Error(`Invalid cost input: "${raw}"`);
	}

	const normalized = trimmed.replaceAll(",", "");
	const cents = parseMoneyToCents(normalized);
	const parsed = moneyCentsSchema.safeParse(cents);
	if (!parsed.success) {
		throw new RangeError("Cost exceeds maximum allowed amount");
	}
	return parsed.data;
}

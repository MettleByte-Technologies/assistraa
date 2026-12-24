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

const usdInputFormatter = new Intl.NumberFormat("en-US", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

/** Formats integer cents for a money input with thousands commas and 2 decimals (e.g. 123450 -> "1,234.50"). */
export function formatCostCentsForInput(cents: number): string {
	return usdInputFormatter.format(cents / 100);
}

/**
 * Formats a money input string live as the user types:
 * strips non-numeric characters (except the first dot), caps decimals at 2 digits,
 * and inserts thousands-grouping commas on the whole-number part.
 */
export function formatLiveMoneyInput(raw: string): string {
	const cleaned = raw.replace(/[^0-9.]/g, "");
	if (cleaned.length === 0) return "";

	const dotIndex = cleaned.indexOf(".");
	const hasDot = dotIndex !== -1;
	const rawWhole = hasDot ? cleaned.slice(0, dotIndex) : cleaned;
	const rawFrac = hasDot
		? cleaned
				.slice(dotIndex + 1)
				.replace(/\./g, "")
				.slice(0, 2)
		: "";

	const normalizedWhole =
		rawWhole.length === 0 ? "0" : rawWhole.replace(/^0+(?=\d)/, "");
	const groupedWhole = normalizedWhole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

	return hasDot ? `${groupedWhole}.${rawFrac}` : groupedWhole;
}

/**
 * Formats a non-empty valid cost input string with thousands commas and 2 decimals.
 * Returns `""` for blank input, or `null` if the string is invalid.
 */
export function formatCostInputOnBlur(raw: string): string | null {
	const trimmed = raw.trim();
	if (trimmed.length === 0) {
		return "";
	}
	try {
		return formatCostCentsForInput(parseCostInput(trimmed));
	} catch {
		return null;
	}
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

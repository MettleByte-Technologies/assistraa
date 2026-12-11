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

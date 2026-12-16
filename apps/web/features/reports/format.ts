import { formatCents, type ReportTotalsDto } from "@workspace/shared";
import { DateTime } from "luxon";

export type ReportPeriodPreset =
	| "ALL"
	| "LAST_7_DAYS"
	| "LAST_30_DAYS"
	| "CUSTOM";

export function formatReportSingleDate(raw: string): string {
	const dt = DateTime.fromISO(raw, { zone: "utc" });
	return dt.isValid ? dt.toFormat("dd LLL yyyy") : raw;
}

export function formatSignedCents(cents: number): {
	text: string;
	isNegative: boolean;
} {
	const isNegative = cents < 0;
	return {
		text: `${isNegative ? "-" : ""}${formatCents(Math.abs(cents))}`,
		isNegative,
	};
}

/**
 * Formats plain YYYY-MM-DD calendar dates in UTC so they never shift by a day
 * across browser timezones.
 */
export function formatReportDateRange(
	dateFrom: string,
	dateTo: string,
): string {
	const from = DateTime.fromISO(dateFrom, { zone: "utc" });
	const to = DateTime.fromISO(dateTo, { zone: "utc" });
	if (!from.isValid || !to.isValid) {
		return `${dateFrom} - ${dateTo}`;
	}
	return `${from.toFormat("dd LLL yyyy")} - ${to.toFormat("dd LLL yyyy")}`;
}

/**
 * Computes preset date ranges in the user's browser timezone.
 * - Last 7 days: today minus 6 days through today
 * - Last 30 days: today minus 29 days through today
 */
export function getReportPresetRange(preset: "LAST_7_DAYS" | "LAST_30_DAYS"): {
	rangeFrom: string;
	rangeTo: string;
} {
	const today = DateTime.local().startOf("day");
	const offsetDays = preset === "LAST_7_DAYS" ? 6 : 29;
	const from = today.minus({ days: offsetDays });
	return {
		rangeFrom: from.toISODate() ?? "",
		rangeTo: today.toISODate() ?? "",
	};
}

export function detectReportPeriodPreset(
	rangeFrom?: string,
	rangeTo?: string,
): ReportPeriodPreset {
	if (!rangeFrom || !rangeTo) return "ALL";
	const last7 = getReportPresetRange("LAST_7_DAYS");
	if (rangeFrom === last7.rangeFrom && rangeTo === last7.rangeTo) {
		return "LAST_7_DAYS";
	}
	const last30 = getReportPresetRange("LAST_30_DAYS");
	if (rangeFrom === last30.rangeFrom && rangeTo === last30.rangeTo) {
		return "LAST_30_DAYS";
	}
	return "CUSTOM";
}

export type ReportMetricKey = keyof ReportTotalsDto;

export function formatReportMetricCell(
	totals: ReportTotalsDto | null,
	key: ReportMetricKey,
): { text: string; isNegative: boolean } {
	if (!totals) {
		return { text: "—", isNegative: false };
	}

	const value = totals[key];
	if (value === null || value === undefined) {
		return { text: "—", isNegative: false };
	}

	if (key === "netProfitPercent") {
		const isNegative = value < 0;
		const absFormatted = Math.abs(value).toFixed(2);
		return {
			text: `${isNegative ? "-" : ""}${absFormatted}%`,
			isNegative,
		};
	}

	const isNegative = value < 0;
	const absCentsFormatted = formatCents(Math.abs(value));
	return {
		text: `${isNegative ? "-" : ""}${absCentsFormatted}`,
		isNegative,
	};
}

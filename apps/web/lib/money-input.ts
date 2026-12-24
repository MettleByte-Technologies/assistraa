import { formatLiveMoneyInput } from "@workspace/shared";
import type { ChangeEvent } from "react";

function countTokenCharsBeforeCaret(raw: string, caret: number): number {
	let count = 0;
	for (let i = 0; i < Math.min(caret, raw.length); i++) {
		const ch = raw[i];
		if (ch !== undefined && /[0-9.]/.test(ch)) {
			count++;
		}
	}
	return count;
}

function findCaretForTokenCount(
	formatted: string,
	targetCount: number,
): number {
	if (targetCount <= 0) return 0;
	let seen = 0;
	for (let i = 0; i < formatted.length; i++) {
		const ch = formatted[i];
		if (ch !== undefined && /[0-9.]/.test(ch)) {
			seen++;
			if (seen >= targetCount) {
				return i + 1;
			}
		}
	}
	return formatted.length;
}

/**
 * Formats a price/cost `<input>` value live with thousands commas while preserving
 * the user's caret position across re-grouping edits.
 */
export function handleLiveMoneyChange(
	event: ChangeEvent<HTMLInputElement>,
	onValueChange: (formatted: string) => void,
): void {
	const input = event.currentTarget;
	const raw = input.value;
	const caret = input.selectionStart ?? raw.length;
	const tokenCount = countTokenCharsBeforeCaret(raw, caret);
	const formatted = formatLiveMoneyInput(raw);

	onValueChange(formatted);

	const nextCaret = findCaretForTokenCount(formatted, tokenCount);
	requestAnimationFrame(() => {
		if (document.activeElement === input) {
			input.setSelectionRange(nextCaret, nextCaret);
		}
	});
}

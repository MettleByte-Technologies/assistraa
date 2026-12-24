"use client";

import {
	formatCostCentsForInput,
	MARGIN_EDITABLE_FIELD_LABELS,
	type MarginEditableField,
	type MarginRowDto,
	parseCostInput,
	type UpdateMarginCostsInput,
	updateMarginCostsSchema,
} from "@workspace/shared";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";
import {
	type KeyboardEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { handleLiveMoneyChange } from "@/lib/money-input";

const AUTO_SAVE_DEBOUNCE_MS = 450;

function focusNextRowCell(rowIndex: number, field: MarginEditableField) {
	const selector = `input[data-margin-row-index="${rowIndex + 1}"][data-margin-field="${field}"]`;
	const nextInput = document.querySelector<HTMLInputElement>(selector);
	if (nextInput) {
		nextInput.focus();
		nextInput.select();
	}
}

interface MarginCostCellProps {
	row: MarginRowDto;
	field: MarginEditableField;
	rowIndex: number;
	onSave: (
		variantId: string,
		input: UpdateMarginCostsInput,
	) => Promise<unknown>;
}

export function MarginCostCell({
	row,
	field,
	rowIndex,
	onSave,
}: MarginCostCellProps) {
	const savedCents = row[field] ?? 0;
	const [draft, setDraft] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const seqRef = useRef(0);
	const chainRef = useRef<Promise<void>>(Promise.resolve());
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const lastQueuedRef = useRef<number | null>(null);

	const displayValue = draft ?? formatCostCentsForInput(savedCents);

	useEffect(
		() => () => {
			if (timerRef.current) {
				clearTimeout(timerRef.current);
			}
		},
		[],
	);

	const enqueueSave = useCallback(
		(cents: number) => {
			if (lastQueuedRef.current === cents) return;
			lastQueuedRef.current = cents;
			const seq = ++seqRef.current;
			setIsSaving(true);

			chainRef.current = chainRef.current.then(async () => {
				try {
					await onSave(
						row.variantId,
						updateMarginCostsSchema.parse({ [field]: cents }),
					);
					if (seq === seqRef.current) {
						setDraft(null);
						setError(null);
						lastQueuedRef.current = null;
					}
				} catch {
					if (seq === seqRef.current) {
						setError("Could not save. Retry or press Escape.");
						lastQueuedRef.current = null;
					}
				} finally {
					if (seq === seqRef.current) {
						setIsSaving(false);
					}
				}
			});
		},
		[field, onSave, row.variantId],
	);

	const clearTimer = () => {
		if (timerRef.current) {
			clearTimeout(timerRef.current);
			timerRef.current = null;
		}
	};

	const handleChange = (value: string) => {
		setDraft(value);
		setError(null);
		clearTimer();
		try {
			const cents = parseCostInput(value);
			if (cents !== savedCents) {
				timerRef.current = setTimeout(() => {
					timerRef.current = null;
					enqueueSave(cents);
				}, AUTO_SAVE_DEBOUNCE_MS);
			}
		} catch {
			// Wait for blur or Enter before showing validation errors.
		}
	};

	const commit = (): boolean => {
		clearTimer();
		let cents: number;
		try {
			cents = parseCostInput(displayValue);
		} catch (err) {
			setError(
				err instanceof RangeError
					? "Amount is too large."
					: "Enter an amount like 12.50",
			);
			return false;
		}

		if (cents === savedCents) {
			setDraft(null);
			setError(null);
			return true;
		}

		setDraft(formatCostCentsForInput(cents));
		enqueueSave(cents);
		return true;
	};

	const revert = () => {
		clearTimer();
		setDraft(null);
		setError(null);
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "Escape") {
			if (draft !== null || error) {
				event.stopPropagation();
			}
			event.preventDefault();
			revert();
			return;
		}

		if (event.key === "Enter") {
			event.preventDefault();
			if (commit()) {
				focusNextRowCell(rowIndex, field);
			}
		}
	};

	return (
		<div className="flex min-w-[108px] flex-col gap-1">
			<div className="relative">
				<span
					aria-hidden="true"
					className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-muted-foreground"
				>
					$
				</span>
				<Input
					type="text"
					inputMode="decimal"
					value={displayValue}
					aria-label={`${MARGIN_EDITABLE_FIELD_LABELS[field]} for ${row.productName} ${row.variantName}`}
					aria-invalid={Boolean(error) || undefined}
					aria-busy={isSaving || undefined}
					data-margin-row-index={rowIndex}
					data-margin-field={field}
					onChange={(event) => handleLiveMoneyChange(event, handleChange)}
					onBlur={commit}
					onKeyDown={handleKeyDown}
					className={cn(
						"h-8 w-28 pr-2 pl-6 text-right text-xs tabular-nums",
						isSaving && "border-primary/50",
						error && "border-destructive focus-visible:ring-destructive/30",
					)}
				/>
			</div>
			{error ? (
				<p
					role="alert"
					className="max-w-[140px] text-[11px] leading-tight text-destructive"
				>
					{error}
				</p>
			) : null}
		</div>
	);
}

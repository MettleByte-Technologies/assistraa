"use client";

import {
	formatCostCentsForInput,
	parseCostInput,
	type ReportCostEditableField,
} from "@workspace/shared";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";
import { type KeyboardEvent, useCallback, useEffect, useRef } from "react";
import { handleLiveMoneyChange } from "@/lib/money-input";

const AUTO_SAVE_DEBOUNCE_MS = 450;

interface ReportCostCellInputProps {
	value: string;
	savedCents: number;
	ariaLabel: string;
	rowIndex: number;
	field: ReportCostEditableField;
	disabled?: boolean;
	isSaving?: boolean;
	errorMessage?: string;
	onChange: (nextValue: string) => void;
	onCommit: (cents: number) => void;
	onRevert: () => void;
	onValidationError: (message: string) => void;
}

function focusNextRowCell(rowIndex: number, field: ReportCostEditableField) {
	const selector = `input[data-cost-row-index="${rowIndex + 1}"][data-cost-field="${field}"]`;
	const nextInput = document.querySelector<HTMLInputElement>(selector);
	if (nextInput) {
		nextInput.focus();
		nextInput.select();
	}
}

export function ReportCostCellInput({
	value,
	savedCents,
	ariaLabel,
	rowIndex,
	field,
	disabled = false,
	isSaving = false,
	errorMessage,
	onChange,
	onCommit,
	onRevert,
	onValidationError,
}: ReportCostCellInputProps) {
	const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const clearDebounce = useCallback(() => {
		if (debounceTimerRef.current !== null) {
			clearTimeout(debounceTimerRef.current);
			debounceTimerRef.current = null;
		}
	}, []);

	useEffect(() => clearDebounce, [clearDebounce]);

	const handleChange = (nextValue: string) => {
		onChange(nextValue);
		clearDebounce();
		if (disabled) return;

		try {
			const cents = parseCostInput(nextValue);
			if (cents !== savedCents) {
				debounceTimerRef.current = setTimeout(() => {
					debounceTimerRef.current = null;
					onCommit(cents);
				}, AUTO_SAVE_DEBOUNCE_MS);
			}
		} catch {
			// Wait for blur or Enter before showing inline validation errors
		}
	};

	const handleAttemptCommit = (): boolean => {
		clearDebounce();
		if (disabled) return true;
		let cents: number;
		try {
			cents = parseCostInput(value);
		} catch (error) {
			if (error instanceof RangeError) {
				onValidationError("Amount is too large. Enter an amount like 12.50");
			} else {
				onValidationError("Enter an amount like 12.50");
			}
			return false;
		}

		if (cents === savedCents) {
			if (value !== formatCostCentsForInput(savedCents)) {
				onRevert();
			}
			return true;
		}

		onChange(formatCostCentsForInput(cents));
		onCommit(cents);
		return true;
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "Escape") {
			if (value !== formatCostCentsForInput(savedCents) || errorMessage) {
				event.stopPropagation();
			}
			if (value !== formatCostCentsForInput(savedCents) || errorMessage) {
				event.stopPropagation();
			}
			event.preventDefault();
			clearDebounce();
			onRevert();
			return;
		}

		if (event.key === "Enter") {
			event.preventDefault();
			const ok = handleAttemptCommit();
			if (ok) {
				focusNextRowCell(rowIndex, field);
			}
		}
	};

	const hasError = Boolean(errorMessage);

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
					value={value}
					disabled={disabled}
					aria-label={ariaLabel}
					aria-invalid={hasError ? "true" : undefined}
					aria-busy={isSaving ? "true" : undefined}
					data-cost-row-index={rowIndex}
					data-cost-field={field}
					onChange={(event) => handleLiveMoneyChange(event, handleChange)}
					onBlur={() => {
						handleAttemptCommit();
					}}
					onKeyDown={handleKeyDown}
					className={cn(
						"h-8 w-28 pl-6 pr-2 text-right text-xs tabular-nums",
						isSaving && "border-primary/50",
						hasError && "border-destructive focus-visible:ring-destructive/30",
					)}
				/>
			</div>
			{errorMessage ? (
				<p
					role="alert"
					className="max-w-[140px] text-[11px] leading-tight text-destructive"
				>
					{errorMessage}
				</p>
			) : null}
		</div>
	);
}

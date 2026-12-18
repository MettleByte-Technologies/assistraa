"use client";

import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";
import {
	type KeyboardEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { parseStockInput } from "../stock-input";

const AUTO_SAVE_DEBOUNCE_MS = 450;

function focusNextRowCell(rowIndex: number, warehouseId: string) {
	const selector = `input[data-inventory-row-index="${rowIndex + 1}"][data-inventory-warehouse-id="${warehouseId}"]`;
	const nextInput = document.querySelector<HTMLInputElement>(selector);
	if (nextInput) {
		nextInput.focus();
		nextInput.select();
	}
}

interface InventoryStockCellProps {
	variantId: string;
	productName: string;
	variantName: string;
	warehouseId: string;
	warehouseName: string;
	quantity: number;
	rowIndex: number;
	onSave: (
		variantId: string,
		warehouseId: string,
		quantity: number,
	) => Promise<unknown>;
}

export function InventoryStockCell({
	variantId,
	productName,
	variantName,
	warehouseId,
	warehouseName,
	quantity,
	rowIndex,
	onSave,
}: InventoryStockCellProps) {
	const savedQuantity = quantity;
	const [draft, setDraft] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const seqRef = useRef(0);
	const chainRef = useRef<Promise<void>>(Promise.resolve());
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const lastQueuedRef = useRef<number | null>(null);

	const displayValue = draft ?? String(savedQuantity);

	useEffect(
		() => () => {
			if (timerRef.current) {
				clearTimeout(timerRef.current);
			}
		},
		[],
	);

	const enqueueSave = useCallback(
		(nextQuantity: number) => {
			if (lastQueuedRef.current === nextQuantity) return;
			lastQueuedRef.current = nextQuantity;
			const seq = ++seqRef.current;
			setIsSaving(true);

			chainRef.current = chainRef.current.then(async () => {
				try {
					await onSave(variantId, warehouseId, nextQuantity);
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
		[onSave, variantId, warehouseId],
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
			const nextQuantity = parseStockInput(value);
			if (nextQuantity !== savedQuantity) {
				timerRef.current = setTimeout(() => {
					timerRef.current = null;
					enqueueSave(nextQuantity);
				}, AUTO_SAVE_DEBOUNCE_MS);
			}
		} catch {
			// Wait for blur or Enter before showing validation errors.
		}
	};

	const commit = (): boolean => {
		clearTimer();
		let nextQuantity: number;
		try {
			nextQuantity = parseStockInput(displayValue);
		} catch (err) {
			setError(
				err instanceof RangeError
					? err.message
					: "Enter a whole number, e.g. 12",
			);
			return false;
		}

		if (nextQuantity === savedQuantity) {
			setDraft(null);
			setError(null);
			return true;
		}

		enqueueSave(nextQuantity);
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
				focusNextRowCell(rowIndex, warehouseId);
			}
		}
	};

	return (
		<div className="flex min-w-[90px] flex-col gap-1">
			<Input
				type="text"
				inputMode="numeric"
				value={displayValue}
				aria-label={`${warehouseName} stock for ${productName} ${variantName}`}
				aria-invalid={Boolean(error) || undefined}
				aria-busy={isSaving || undefined}
				data-inventory-row-index={rowIndex}
				data-inventory-warehouse-id={warehouseId}
				onChange={(event) => handleChange(event.target.value)}
				onBlur={commit}
				onKeyDown={handleKeyDown}
				className={cn(
					"h-8 w-24 text-right text-xs tabular-nums",
					isSaving && "border-primary/50",
					error && "border-destructive focus-visible:ring-destructive/30",
				)}
			/>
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

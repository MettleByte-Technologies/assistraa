"use client";

import { formatCostCentsForInput, parseCostInput } from "@workspace/shared";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
	InputGroupText,
} from "@workspace/ui/components/input-group";
import { useState } from "react";
import { handleLiveMoneyChange } from "@/lib/money-input";

interface MoneyInputProps {
	id?: string;
	value: string;
	onChange: (value: string) => void;
	onBlur?: () => void;
	placeholder?: string;
	disabled?: boolean;
	required?: boolean;
	error?: string;
	"aria-invalid"?: boolean;
	"aria-describedby"?: string;
}

export function MoneyInput({
	id,
	value,
	onChange,
	onBlur,
	placeholder = "0.00",
	disabled = false,
	required = false,
	error,
	"aria-invalid": ariaInvalid,
	"aria-describedby": ariaDescribedBy,
}: MoneyInputProps) {
	const [blurError, setBlurError] = useState<string | null>(null);

	const handleBlur = () => {
		const trimmed = value.trim();
		if (trimmed.length === 0) {
			if (required) {
				setBlurError("Amount is required.");
			} else {
				setBlurError(null);
				if (value !== "") onChange("");
			}
			onBlur?.();
			return;
		}

		try {
			const cents = parseCostInput(trimmed);
			setBlurError(null);
			onChange(formatCostCentsForInput(cents));
		} catch (err) {
			setBlurError(
				err instanceof RangeError
					? "Amount exceeds the maximum allowed value."
					: "Enter a valid dollar amount (up to 2 decimals).",
			);
		}
		onBlur?.();
	};

	const effectiveError = error ?? blurError ?? undefined;

	return (
		<div className="flex flex-col gap-1">
			<InputGroup className="hover:border-primary/50 focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/20">
				<InputGroupAddon align="inline-start">
					<InputGroupText>$</InputGroupText>
				</InputGroupAddon>
				<InputGroupInput
					id={id}
					type="text"
					inputMode="decimal"
					value={value}
					className="hover:bg-transparent tabular-nums"
					onKeyDown={(e) => {
						if (
							e.key === "e" ||
							e.key === "E" ||
							e.key === "+" ||
							e.key === "-"
						) {
							e.preventDefault();
						}
					}}
					onChange={(e) => {
						if (blurError) setBlurError(null);
						handleLiveMoneyChange(e, onChange);
					}}
					onBlur={handleBlur}
					placeholder={placeholder}
					disabled={disabled}
					aria-invalid={ariaInvalid ?? Boolean(effectiveError)}
					aria-describedby={ariaDescribedBy}
				/>
			</InputGroup>
			{effectiveError && !error ? (
				<p className="text-xs text-destructive">{effectiveError}</p>
			) : null}
		</div>
	);
}

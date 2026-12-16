"use client";

import { IconCalendar } from "@tabler/icons-react";
import { Calendar } from "@workspace/ui/components/calendar";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@workspace/ui/components/popover";
import { cn } from "@workspace/ui/lib/utils";
import { format } from "date-fns";
import { useState } from "react";
import type { DateRange } from "react-day-picker";

const DATE_TRIGGER_CLASS =
	"flex h-10 w-full items-center justify-start gap-2 rounded-md border border-input bg-input/30 px-3 py-1 text-left text-base font-normal text-foreground transition-[color,background-color,border-color,box-shadow] duration-150 ease-out outline-none hover:border-primary/40 hover:bg-input/40 focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted/40 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 focus-visible:aria-invalid:border-destructive focus-visible:aria-invalid:ring-destructive/25 data-[empty=true]:text-muted-foreground md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40";

function parseIsoDateLocal(raw?: string): Date | undefined {
	if (!raw) return undefined;
	const parts = raw.split("-").map(Number);
	const y = parts[0];
	const m = parts[1];
	const d = parts[2];
	if (!y || !m || !d) return undefined;
	const date = new Date(y, m - 1, d);
	if (Number.isNaN(date.getTime())) return undefined;
	return date;
}

function toIsoDateLocal(date: Date): string {
	return format(date, "yyyy-MM-dd");
}

export interface DatePickerProps {
	id?: string;
	value?: string;
	onChange: (value: string) => void;
	placeholder?: string;
	disabled?: boolean;
	"aria-invalid"?: boolean;
	className?: string;
}

export function DatePicker({
	id,
	value,
	onChange,
	placeholder = "Pick a date",
	disabled = false,
	"aria-invalid": ariaInvalid,
	className,
}: DatePickerProps) {
	const [open, setOpen] = useState(false);
	const selected = parseIsoDateLocal(value);

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<button
						id={id}
						type="button"
						disabled={disabled}
						aria-invalid={ariaInvalid}
						data-empty={!selected}
						className={cn(DATE_TRIGGER_CLASS, className)}
					>
						<IconCalendar
							className="size-4 shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
						<span className="truncate">
							{selected ? format(selected, "MMM d, yyyy") : placeholder}
						</span>
					</button>
				}
			/>
			<PopoverContent align="start" className="w-auto p-0">
				<Calendar
					mode="single"
					selected={selected}
					defaultMonth={selected}
					onSelect={(date) => {
						onChange(date ? toIsoDateLocal(date) : "");
						setOpen(false);
					}}
				/>
			</PopoverContent>
		</Popover>
	);
}

export interface DateRangePickerProps {
	id?: string;
	from?: string;
	to?: string;
	onChange: (range: { from: string; to: string }) => void;
	placeholder?: string;
	disabled?: boolean;
	"aria-invalid"?: boolean;
	className?: string;
	numberOfMonths?: number;
}

export function DateRangePicker({
	id,
	from,
	to,
	onChange,
	placeholder = "Pick a date range",
	disabled = false,
	"aria-invalid": ariaInvalid,
	className,
	numberOfMonths = 2,
}: DateRangePickerProps) {
	const [open, setOpen] = useState(false);
	const fromDate = parseIsoDateLocal(from);
	const toDate = parseIsoDateLocal(to);
	const selectedRange: DateRange | undefined =
		fromDate || toDate ? { from: fromDate, to: toDate } : undefined;

	const label = fromDate
		? toDate
			? `${format(fromDate, "MMM d, yyyy")} – ${format(toDate, "MMM d, yyyy")}`
			: format(fromDate, "MMM d, yyyy")
		: placeholder;

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<button
						id={id}
						type="button"
						disabled={disabled}
						aria-invalid={ariaInvalid}
						data-empty={!fromDate}
						className={cn(DATE_TRIGGER_CLASS, className)}
					>
						<IconCalendar
							className="size-4 shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
						<span className="truncate">{label}</span>
					</button>
				}
			/>
			<PopoverContent align="start" className="w-auto p-0">
				<Calendar
					mode="range"
					numberOfMonths={numberOfMonths}
					selected={selectedRange}
					defaultMonth={fromDate}
					onSelect={(range) => {
						onChange({
							from: range?.from ? toIsoDateLocal(range.from) : "",
							to: range?.to ? toIsoDateLocal(range.to) : "",
						});
					}}
				/>
			</PopoverContent>
		</Popover>
	);
}

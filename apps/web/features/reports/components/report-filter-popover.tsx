"use client";

import { FilterIcon } from "@assistra/icons";
import { SALES_CHANNELS, type SalesChannel } from "@workspace/shared";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@workspace/ui/components/popover";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@workspace/ui/components/select";
import { useEffect, useId, useState } from "react";
import {
	detectReportPeriodPreset,
	getReportPresetRange,
	type ReportPeriodPreset,
} from "../format";
import { REPORT_CHANNEL_LABELS } from "../labels";

export interface ReportFilterValues {
	salesChannel?: SalesChannel;
	rangeFrom?: string;
	rangeTo?: string;
}

const PERIOD_OPTIONS: ReadonlyArray<{
	value: ReportPeriodPreset;
	label: string;
}> = [
	{ value: "ALL", label: "All time" },
	{ value: "LAST_7_DAYS", label: "Last 7 days" },
	{ value: "LAST_30_DAYS", label: "Last 30 days" },
	{ value: "CUSTOM", label: "Custom date range" },
];

interface ReportFilterPopoverProps {
	applied: ReportFilterValues;
	onApply: (next: ReportFilterValues) => void;
	onClear: () => void;
}

export function ReportFilterPopover({
	applied,
	onApply,
	onClear,
}: ReportFilterPopoverProps) {
	const [open, setOpen] = useState(false);
	const periodId = useId();
	const channelId = useId();
	const fromId = useId();
	const toId = useId();

	const [draftPeriod, setDraftPeriod] = useState<ReportPeriodPreset>("ALL");
	const [draftFrom, setDraftFrom] = useState("");
	const [draftTo, setDraftTo] = useState("");
	const [draftChannel, setDraftChannel] = useState<SalesChannel | "ALL">("ALL");
	const [fromError, setFromError] = useState<string | null>(null);
	const [toError, setToError] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;
		const detected = detectReportPeriodPreset(
			applied.rangeFrom,
			applied.rangeTo,
		);
		setDraftPeriod(detected);
		setDraftFrom(applied.rangeFrom ?? "");
		setDraftTo(applied.rangeTo ?? "");
		setDraftChannel(applied.salesChannel ?? "ALL");
		setFromError(null);
		setToError(null);
	}, [open, applied.rangeFrom, applied.rangeTo, applied.salesChannel]);

	const activeCount =
		(applied.salesChannel ? 1 : 0) +
		(applied.rangeFrom && applied.rangeTo ? 1 : 0);

	const handleApply = () => {
		setFromError(null);
		setToError(null);

		let nextFrom: string | undefined;
		let nextTo: string | undefined;

		if (draftPeriod === "LAST_7_DAYS" || draftPeriod === "LAST_30_DAYS") {
			const range = getReportPresetRange(draftPeriod);
			nextFrom = range.rangeFrom;
			nextTo = range.rangeTo;
		} else if (draftPeriod === "CUSTOM") {
			let hasError = false;
			if (!draftFrom) {
				setFromError("Start date is required.");
				hasError = true;
			}
			if (!draftTo) {
				setToError("End date is required.");
				hasError = true;
			}
			if (draftFrom && draftTo && draftFrom > draftTo) {
				setToError("End date must be on or after start date.");
				hasError = true;
			}
			if (hasError) return;
			nextFrom = draftFrom;
			nextTo = draftTo;
		}

		onApply({
			salesChannel: draftChannel === "ALL" ? undefined : draftChannel,
			rangeFrom: nextFrom,
			rangeTo: nextTo,
		});
		setOpen(false);
	};

	const handleClear = () => {
		setDraftPeriod("ALL");
		setDraftFrom("");
		setDraftTo("");
		setDraftChannel("ALL");
		setFromError(null);
		setToError(null);
		onClear();
		setOpen(false);
	};

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<Button type="button" variant="outline" className="gap-2">
						<FilterIcon className="size-4" />
						<span>Filters</span>
						{activeCount > 0 ? (
							<Badge
								variant="secondary"
								className="h-5 min-w-5 rounded-full px-1.5 text-[11px] tabular-nums"
							>
								{activeCount}
							</Badge>
						) : null}
					</Button>
				}
			/>
			<PopoverContent align="end" className="w-80 p-4">
				<div className="flex flex-col gap-4">
					<div className="flex flex-col gap-1.5">
						<Label htmlFor={periodId}>Time period</Label>
						<Select
							value={draftPeriod}
							onValueChange={(val) => {
								if (!val) return;
								setDraftPeriod(val as ReportPeriodPreset);
								setFromError(null);
								setToError(null);
							}}
						>
							<SelectTrigger id={periodId} className="w-full">
								<SelectValue>
									{PERIOD_OPTIONS.find((o) => o.value === draftPeriod)?.label}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{PERIOD_OPTIONS.map((opt) => (
									<SelectItem key={opt.value} value={opt.value}>
										{opt.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					{draftPeriod === "CUSTOM" ? (
						<div className="grid grid-cols-2 gap-3">
							<div className="flex flex-col gap-1.5">
								<Label htmlFor={fromId}>From</Label>
								<Input
									id={fromId}
									type="date"
									value={draftFrom}
									onChange={(e) => {
										setDraftFrom(e.target.value);
										setFromError(null);
									}}
									aria-invalid={Boolean(fromError)}
								/>
								{fromError ? (
									<p role="alert" className="text-xs text-destructive">
										{fromError}
									</p>
								) : null}
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor={toId}>To</Label>
								<Input
									id={toId}
									type="date"
									value={draftTo}
									onChange={(e) => {
										setDraftTo(e.target.value);
										setToError(null);
									}}
									aria-invalid={Boolean(toError)}
								/>
								{toError ? (
									<p role="alert" className="text-xs text-destructive">
										{toError}
									</p>
								) : null}
							</div>
						</div>
					) : null}

					<div className="flex flex-col gap-1.5">
						<Label htmlFor={channelId}>Channel</Label>
						<Select
							value={draftChannel}
							onValueChange={(val) => {
								if (!val) return;
								setDraftChannel(val as SalesChannel | "ALL");
							}}
						>
							<SelectTrigger id={channelId} className="w-full">
								<SelectValue>
									{draftChannel === "ALL"
										? "All channels"
										: REPORT_CHANNEL_LABELS[draftChannel]}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="ALL">All channels</SelectItem>
								{SALES_CHANNELS.map((channel) => (
									<SelectItem key={channel} value={channel}>
										{REPORT_CHANNEL_LABELS[channel]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					<div className="flex items-center justify-end gap-2 pt-1">
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={handleClear}
						>
							Clear
						</Button>
						<Button type="button" size="sm" onClick={handleApply}>
							Apply
						</Button>
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}

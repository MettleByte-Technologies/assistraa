"use client";

import { FilterIcon } from "@assistra/icons";
import type { ReportStatusBreakdownItemDto } from "@workspace/shared";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@workspace/ui/components/popover";
import { useEffect, useId, useState } from "react";

export interface ReportOrdersFilterValues {
	status?: string[];
	orderDateFrom?: string;
	orderDateTo?: string;
}

interface ReportOrdersFilterPopoverProps {
	statusBreakdown: ReportStatusBreakdownItemDto[];
	applied: ReportOrdersFilterValues;
	onApply: (next: ReportOrdersFilterValues) => void;
	onClear: () => void;
}

export function ReportOrdersFilterPopover({
	statusBreakdown,
	applied,
	onApply,
	onClear,
}: ReportOrdersFilterPopoverProps) {
	const [open, setOpen] = useState(false);
	const fromId = useId();
	const toId = useId();

	const [draftStatuses, setDraftStatuses] = useState<string[]>([]);
	const [draftFrom, setDraftFrom] = useState("");
	const [draftTo, setDraftTo] = useState("");
	const [fromError, setFromError] = useState<string | null>(null);
	const [toError, setToError] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;
		setDraftStatuses(applied.status ?? []);
		setDraftFrom(applied.orderDateFrom ?? "");
		setDraftTo(applied.orderDateTo ?? "");
		setFromError(null);
		setToError(null);
	}, [open, applied.status, applied.orderDateFrom, applied.orderDateTo]);

	const activeCount =
		(applied.status && applied.status.length > 0 ? 1 : 0) +
		(applied.orderDateFrom && applied.orderDateTo ? 1 : 0);

	const toggleStatus = (statusKey: string, checked: boolean) => {
		setDraftStatuses((prev) =>
			checked ? [...prev, statusKey] : prev.filter((k) => k !== statusKey),
		);
	};

	const handleApply = () => {
		setFromError(null);
		setToError(null);

		const hasFrom = Boolean(draftFrom);
		const hasTo = Boolean(draftTo);
		if (hasFrom !== hasTo) {
			if (!hasFrom) setFromError("Start date is required.");
			if (!hasTo) setToError("End date is required.");
			return;
		}
		if (draftFrom && draftTo && draftFrom > draftTo) {
			setToError("End date must be on or after start date.");
			return;
		}

		onApply({
			status: draftStatuses.length > 0 ? draftStatuses : undefined,
			orderDateFrom: draftFrom || undefined,
			orderDateTo: draftTo || undefined,
		});
		setOpen(false);
	};

	const handleClear = () => {
		setDraftStatuses([]);
		setDraftFrom("");
		setDraftTo("");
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
					<div className="flex flex-col gap-2">
						<Label>Order status</Label>
						{statusBreakdown.length === 0 ? (
							<p className="text-xs text-muted-foreground">
								No statuses available.
							</p>
						) : (
							<div className="flex max-h-44 flex-col gap-2 overflow-y-auto pr-1">
								{statusBreakdown.map((item) => {
									const checked = draftStatuses.includes(item.statusKey);
									const checkboxId = `status-filter-${item.statusKey}`;
									return (
										<div
											key={item.statusKey}
											className="flex items-center justify-between gap-2 text-sm"
										>
											<span className="flex items-center gap-2">
												<Checkbox
													id={checkboxId}
													checked={checked}
													onCheckedChange={(val) =>
														toggleStatus(item.statusKey, Boolean(val))
													}
												/>
												<Label
													htmlFor={checkboxId}
													className="cursor-pointer font-normal text-foreground"
												>
													{item.status}
												</Label>
											</span>
											<span className="text-xs text-muted-foreground tabular-nums">
												{item.lineCount.toLocaleString()}
											</span>
										</div>
									);
								})}
							</div>
						)}
					</div>

					<div className="grid grid-cols-2 gap-3">
						<div className="flex flex-col gap-1.5">
							<Label htmlFor={fromId}>Order date from</Label>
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
							<Label htmlFor={toId}>Order date to</Label>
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

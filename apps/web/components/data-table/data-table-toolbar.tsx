"use client";

import { SearchNormal1Icon } from "@assistra/icons";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from "@workspace/ui/components/input-group";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@workspace/ui/components/select";
import type { ReactNode } from "react";

interface DataTableToolbarProps {
	searchValue?: string;
	onSearchChange?: (value: string) => void;
	searchPlaceholder?: string;
	showSearch?: boolean;
	toolbarLeft?: ReactNode;
	toolbarRight?: ReactNode;
	selectedCount: number;
	bulkActions?: ReactNode;
	pageSize?: number;
	pageSizeOptions?: readonly number[];
	totalRows?: number;
	onPageSizeChange?: (pageSize: number) => void;
}

export function DataTableToolbar({
	searchValue = "",
	onSearchChange,
	searchPlaceholder = "Search",
	showSearch = false,
	toolbarLeft,
	toolbarRight,
	selectedCount,
	bulkActions,
	pageSize,
	pageSizeOptions = [10, 20, 50, 100],
	totalRows,
	onPageSizeChange,
}: DataTableToolbarProps) {
	const showResultsSummary =
		pageSize !== undefined &&
		totalRows !== undefined &&
		Boolean(onPageSizeChange);
	const showBulk = selectedCount > 0 && Boolean(bulkActions);
	const hasContent =
		showSearch ||
		Boolean(toolbarLeft) ||
		Boolean(toolbarRight) ||
		showBulk ||
		showResultsSummary;

	if (!hasContent) return null;

	const mergedSizes =
		pageSize !== undefined && !pageSizeOptions.includes(pageSize)
			? [pageSize, ...pageSizeOptions].sort((a, b) => a - b)
			: pageSizeOptions;

	return (
		<div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
			<div className="flex flex-wrap items-center gap-3">
				{showSearch ? (
					<InputGroup className="h-9 w-64 rounded-lg bg-muted/50">
						<InputGroupAddon align="inline-start">
							<SearchNormal1Icon />
						</InputGroupAddon>
						<InputGroupInput
							value={searchValue}
							onChange={(e) => onSearchChange?.(e.target.value)}
							placeholder={searchPlaceholder}
							aria-label={searchPlaceholder}
							className="text-sm"
						/>
					</InputGroup>
				) : null}
				{toolbarLeft}
				{showBulk ? bulkActions : null}
			</div>
			<div className="flex flex-wrap items-center gap-3">
				{showResultsSummary ? (
					<div className="flex items-center gap-2 text-xs text-muted-foreground">
						<span>Showing</span>
						<Select
							value={String(pageSize)}
							onValueChange={(value) => {
								if (value) onPageSizeChange?.(Number(value));
							}}
						>
							<SelectTrigger
								size="sm"
								aria-label="Rows per page"
								className="h-8 rounded-lg bg-card px-2.5 text-xs font-medium text-foreground tabular-nums"
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent align="end">
								<SelectGroup>
									{mergedSizes.map((size) => (
										<SelectItem key={size} value={String(size)}>
											{size}
										</SelectItem>
									))}
								</SelectGroup>
							</SelectContent>
						</Select>
						<span className="tabular-nums">
							of {totalRows.toLocaleString()} results
						</span>
					</div>
				) : null}
				{toolbarRight}
			</div>
		</div>
	);
}

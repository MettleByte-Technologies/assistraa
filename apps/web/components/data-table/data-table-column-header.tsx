"use client";

import { ArrowDownIcon, ArrowUp1Icon } from "@assistra/icons";
import { IconSelector } from "@tabler/icons-react";
import type { Column } from "@tanstack/react-table";
import { cn } from "@workspace/ui/lib/utils";

interface DataTableColumnHeaderProps<TData, TValue> {
	column: Column<TData, TValue>;
	title: string;
	className?: string;
}

export function DataTableColumnHeader<TData, TValue>({
	column,
	title,
	className,
}: DataTableColumnHeaderProps<TData, TValue>) {
	if (!column.getCanSort()) {
		return <span className={className}>{title}</span>;
	}

	const sorted = column.getIsSorted();

	return (
		<button
			type="button"
			onClick={() => {
				if (sorted === "desc") {
					column.clearSorting();
				} else {
					column.toggleSorting(sorted === "asc");
				}
			}}
			className={cn(
				"inline-flex items-center gap-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground",
				className,
			)}
		>
			<span>{title}</span>
			{sorted === "asc" ? (
				<ArrowUp1Icon className="size-3.5 text-foreground" />
			) : sorted === "desc" ? (
				<ArrowDownIcon className="size-3.5 text-foreground" />
			) : (
				<IconSelector className="size-3.5 text-muted-foreground/70" />
			)}
		</button>
	);
}

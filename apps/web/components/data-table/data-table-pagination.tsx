"use client";

import { ArrowLeft1Icon, ArrowRight1Icon } from "@assistra/icons";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";

interface DataTablePaginationProps {
	pageIndex: number;
	pageCount: number;
	onPageChange: (pageIndex: number) => void;
	totalRows?: number;
}

function getPageItems(
	currentPage: number,
	totalPages: number,
): Array<number | "ellipsis"> {
	if (totalPages <= 7) {
		return Array.from({ length: totalPages }, (_, i) => i);
	}

	const items: Array<number | "ellipsis"> = [0];
	const left = Math.max(1, currentPage - 1);
	const right = Math.min(totalPages - 2, currentPage + 1);

	if (left > 1) items.push("ellipsis");
	for (let i = left; i <= right; i++) {
		items.push(i);
	}
	if (right < totalPages - 2) items.push("ellipsis");
	items.push(totalPages - 1);

	return items;
}

export function DataTablePagination({
	pageIndex,
	pageCount,
	onPageChange,
	totalRows,
}: DataTablePaginationProps) {
	if (pageCount <= 1 && totalRows === undefined) {
		return null;
	}

	const safePageCount = Math.max(1, pageCount);
	const items = getPageItems(pageIndex, safePageCount);

	return (
		<div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-border px-4 py-3.5">
			<Button
				type="button"
				variant="ghost"
				size="icon-sm"
				aria-label="Previous page"
				disabled={pageIndex <= 0}
				onClick={() => onPageChange(pageIndex - 1)}
				className="size-8 rounded-lg"
			>
				<ArrowLeft1Icon />
			</Button>

			{items.map((item, idx) =>
				item === "ellipsis" ? (
					<span
						key={`ellipsis-${idx === 1 ? "start" : "end"}`}
						className="inline-flex h-8 min-w-8 items-center justify-center px-2 text-xs text-muted-foreground"
					>
						…
					</span>
				) : (
					<Button
						key={item}
						type="button"
						variant={item === pageIndex ? "secondary" : "outline"}
						size="icon-sm"
						aria-label={`Page ${item + 1}`}
						aria-current={item === pageIndex ? "page" : undefined}
						onClick={() => onPageChange(item)}
						className={cn(
							"size-8 rounded-lg text-xs font-medium tabular-nums",
							item === pageIndex
								? "border-transparent bg-muted text-foreground hover:bg-muted"
								: "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground",
						)}
					>
						{item + 1}
					</Button>
				),
			)}

			<Button
				type="button"
				variant="ghost"
				size="icon-sm"
				aria-label="Next page"
				disabled={pageIndex >= safePageCount - 1}
				onClick={() => onPageChange(pageIndex + 1)}
				className="size-8 rounded-lg"
			>
				<ArrowRight1Icon />
			</Button>
		</div>
	);
}

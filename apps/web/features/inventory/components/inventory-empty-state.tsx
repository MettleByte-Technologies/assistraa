"use client";

import { Button } from "@workspace/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@workspace/ui/components/empty";
import Link from "next/link";

interface InventoryEmptyStateProps {
	hasActiveFilters: boolean;
	onClearFilters: () => void;
}

export function InventoryEmptyState({
	hasActiveFilters,
	onClearFilters,
}: InventoryEmptyStateProps) {
	return (
		<div className="rounded-2xl border border-border bg-card">
			<Empty className="py-16">
				<EmptyMedia>
					<div
						aria-hidden="true"
						className="flex w-52 flex-col gap-2 rounded-2xl border border-border/60 bg-muted/40 p-3"
					>
						<div className="flex items-center justify-between rounded-lg bg-card px-2.5 py-2 shadow-2xs">
							<span className="flex items-center gap-2">
								<span className="size-2 rounded-full bg-primary" />
								<span className="h-2 w-16 rounded-full bg-muted" />
							</span>
							<span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] font-semibold text-primary">
								42
							</span>
						</div>
						<div className="flex items-center justify-between rounded-lg bg-card/80 px-2.5 py-2">
							<span className="flex items-center gap-2">
								<span className="size-2 rounded-full bg-muted-foreground/30" />
								<span className="h-2 w-20 rounded-full bg-muted" />
							</span>
							<span className="h-2 w-6 rounded-full bg-muted" />
						</div>
						<div className="flex items-center justify-between rounded-lg bg-card/60 px-2.5 py-2 opacity-70">
							<span className="flex items-center gap-2">
								<span className="size-2 rounded-full bg-muted-foreground/20" />
								<span className="h-2 w-14 rounded-full bg-muted" />
							</span>
							<span className="h-2 w-6 rounded-full bg-muted" />
						</div>
					</div>
				</EmptyMedia>
				<EmptyHeader>
					<EmptyTitle>
						{hasActiveFilters
							? "No variants match your filters"
							: "No inventory data yet"}
					</EmptyTitle>
					<EmptyDescription>
						{hasActiveFilters
							? "Try clearing the filters to see all variants again."
							: "Add products with variants and warehouses to track stock here."}
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					{hasActiveFilters ? (
						<Button type="button" variant="outline" onClick={onClearFilters}>
							Clear filters
						</Button>
					) : (
						<Button nativeButton={false} render={<Link href="/products" />}>
							Go to Products
						</Button>
					)}
				</EmptyContent>
			</Empty>
		</div>
	);
}

"use client";

import { AddIcon } from "@assistra/icons";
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

interface ProductsEmptyStateProps {
	hasActiveFilters: boolean;
	onClearFilters: () => void;
}

export function ProductsEmptyState({
	hasActiveFilters,
	onClearFilters,
}: ProductsEmptyStateProps) {
	if (hasActiveFilters) {
		return (
			<div className="rounded-2xl border border-border bg-card">
				<Empty className="py-16">
					<EmptyHeader>
						<EmptyTitle>No products match these filters</EmptyTitle>
						<EmptyDescription>
							Try adjusting or clearing your active filters to see more
							products.
						</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Button type="button" variant="outline" onClick={onClearFilters}>
							Clear filters
						</Button>
					</EmptyContent>
				</Empty>
			</div>
		);
	}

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
								<span className="h-2 w-20 rounded-full bg-muted" />
							</span>
							<span className="h-2 w-6 rounded-full bg-muted" />
						</div>
						<div className="flex items-center justify-between rounded-lg bg-card/80 px-2.5 py-2">
							<span className="flex items-center gap-2">
								<span className="size-2 rounded-full bg-muted-foreground/30" />
								<span className="h-2 w-16 rounded-full bg-muted" />
							</span>
							<span className="h-2 w-6 rounded-full bg-muted" />
						</div>
						<div className="flex items-center justify-between rounded-lg bg-card/60 px-2.5 py-2 opacity-70">
							<span className="flex items-center gap-2">
								<span className="size-2 rounded-full bg-muted-foreground/20" />
								<span className="h-2 w-24 rounded-full bg-muted" />
							</span>
							<span className="h-2 w-6 rounded-full bg-muted" />
						</div>
					</div>
				</EmptyMedia>
				<EmptyHeader>
					<EmptyTitle>No products yet</EmptyTitle>
					<EmptyDescription>
						Your catalog is empty. Products created for this workspace will
						appear here.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Button nativeButton={false} render={<Link href="/products/new" />}>
						<AddIcon className="size-4" />
						Create Product
					</Button>
				</EmptyContent>
			</Empty>
		</div>
	);
}

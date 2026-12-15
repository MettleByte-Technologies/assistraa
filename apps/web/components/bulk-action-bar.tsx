"use client";

import { IconX } from "@tabler/icons-react";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

export interface BulkActionBarProps {
	selectedCount: number;
	itemLabel?: string;
	onClearSelection: () => void;
	children: ReactNode;
	className?: string;
}

export function BulkActionBar({
	selectedCount,
	itemLabel,
	onClearSelection,
	children,
	className,
}: BulkActionBarProps) {
	const labelText = itemLabel
		? `${selectedCount === 1 ? itemLabel : `${itemLabel}s`} selected`
		: "selected";

	return (
		<AnimatePresence>
			{selectedCount > 0 ? (
				<motion.div
					initial={{ opacity: 0, y: 16 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: 16 }}
					transition={{ duration: 0.18, ease: "easeOut" }}
					role="region"
					aria-label="Bulk actions"
					className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4"
				>
					<div
						className={cn(
							"pointer-events-auto flex items-center gap-3.5 rounded-full border border-border/60 bg-card py-2 pr-3 pl-2.5 shadow-[0_8px_30px_rgb(0,0,0,0.12)]",
							className,
						)}
					>
						<div className="flex items-center gap-2.5">
							<span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold tabular-nums text-primary">
								{selectedCount}
							</span>
							<span className="text-sm font-medium text-foreground">
								{labelText}
							</span>
						</div>
						<div className="flex items-center gap-2">{children}</div>
						<Button
							type="button"
							variant="ghost"
							size="icon-sm"
							onClick={onClearSelection}
							aria-label="Clear selection"
							className="text-muted-foreground hover:text-foreground"
						>
							<IconX className="size-4" />
						</Button>
					</div>
				</motion.div>
			) : null}
		</AnimatePresence>
	);
}

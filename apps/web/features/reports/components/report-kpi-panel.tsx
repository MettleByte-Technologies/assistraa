"use client";

import { cn } from "@workspace/ui/lib/utils";

export type ReportKpiTone =
	| "default"
	| "muted"
	| "destructive"
	| "warning"
	| "primary";

export interface ReportKpiItem {
	key: string;
	label: string;
	value: string;
	tone?: ReportKpiTone;
}

interface ReportKpiPanelProps {
	items: readonly ReportKpiItem[];
	columns?: 3 | 4;
	className?: string;
}

const TONE_CLASS: Record<ReportKpiTone, string> = {
	default: "text-foreground",
	muted: "text-muted-foreground",
	destructive: "text-destructive",
	warning: "text-amber-600 dark:text-amber-400",
	primary: "text-primary",
};

export function ReportKpiPanel({
	items,
	columns = 4,
	className,
}: ReportKpiPanelProps) {
	return (
		<div
			className={cn(
				"grid overflow-hidden rounded-xl border border-border bg-card",
				columns === 3
					? "grid-cols-1 sm:grid-cols-3"
					: "grid-cols-2 sm:grid-cols-4",
				className,
			)}
		>
			{items.map((item, idx) => {
				const isLastCol3 = (idx + 1) % 3 === 0;
				const isLastCol2 = (idx + 1) % 2 === 0;
				const isLastCol4 = (idx + 1) % 4 === 0;
				const isLastRowDesktop =
					idx >= items.length - (items.length % columns || columns);
				const isLastRowMobile =
					columns === 3
						? idx === items.length - 1
						: idx >= items.length - (items.length % 2 || 2);

				return (
					<div
						key={item.key}
						className={cn(
							"border-border px-4 py-3.5",
							!isLastRowMobile && "border-b",
							isLastRowDesktop ? "sm:border-b-0" : "sm:border-b",
							columns === 3
								? !isLastCol3 && "sm:border-r"
								: cn(
										!isLastCol2 && "border-r",
										!isLastCol4 ? "sm:border-r" : "sm:border-r-0",
									),
						)}
					>
						<p className="text-xs text-muted-foreground">{item.label}</p>
						<p
							className={cn(
								"mt-1 text-lg font-semibold tabular-nums",
								TONE_CLASS[item.tone ?? "default"],
							)}
						>
							{item.value}
						</p>
					</div>
				);
			})}
		</div>
	);
}

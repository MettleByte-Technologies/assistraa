"use client";

import { cn } from "@workspace/ui/lib/utils";
import type * as React from "react";

interface ProgressProps extends React.ComponentProps<"div"> {
	value?: number;
	indeterminate?: boolean;
}

function Progress({
	className,
	value = 0,
	indeterminate = false,
	...props
}: ProgressProps) {
	const clamped = Math.min(100, Math.max(0, value));

	return (
		<div
			role="progressbar"
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={indeterminate ? undefined : Math.round(clamped)}
			data-slot="progress"
			className={cn(
				"relative h-2 w-full overflow-hidden rounded-full bg-muted",
				className,
			)}
			{...props}
		>
			<div
				data-slot="progress-indicator"
				className={cn(
					"h-full rounded-full bg-primary transition-all duration-200",
					indeterminate && "w-1/3 animate-pulse",
				)}
				style={indeterminate ? undefined : { width: `${clamped}%` }}
			/>
		</div>
	);
}

export { Progress };

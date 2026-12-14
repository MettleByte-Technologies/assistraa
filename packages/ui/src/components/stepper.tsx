"use client";

import { IconCheck } from "@tabler/icons-react";
import { Badge } from "@workspace/ui/components/badge";
import { cn } from "@workspace/ui/lib/utils";

export interface StepperStepItem {
	key: string;
	title: string;
	description?: string;
	available?: boolean;
}

interface StepperProps {
	steps: readonly StepperStepItem[];
	currentStepIndex: number;
	onStepSelect?: (index: number) => void;
	allowFreeNavigation?: boolean;
	orientation?: "horizontal" | "vertical";
	className?: string;
}

export function Stepper({
	steps,
	currentStepIndex,
	onStepSelect,
	allowFreeNavigation = false,
	orientation = "horizontal",
	className,
}: StepperProps) {
	return (
		<nav aria-label="Progress" className={cn("w-full", className)}>
			<ol
				className={cn(
					"flex flex-col gap-2",
					orientation === "horizontal" && "lg:flex-row lg:items-start lg:gap-4",
				)}
			>
				{steps.map((step, index) => {
					const isAvailable = step.available !== false;
					const isCurrent = isAvailable && index === currentStepIndex;
					const isCompleted = isAvailable && index < currentStepIndex;
					const isClickable =
						Boolean(onStepSelect) &&
						isAvailable &&
						(allowFreeNavigation || isCompleted);

					const indicator = (
						<span
							className={cn(
								"flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums transition-colors",
								isCompleted &&
									"border-primary bg-primary text-primary-foreground",
								isCurrent &&
									"border-primary bg-primary/10 text-primary ring-2 ring-primary/20",
								isAvailable &&
									!isCompleted &&
									!isCurrent &&
									"border-border bg-muted/50 text-muted-foreground",
								!isAvailable &&
									"border-border/70 bg-muted/30 text-muted-foreground",
							)}
						>
							{isCompleted ? (
								<IconCheck className="size-4" aria-hidden="true" />
							) : (
								index + 1
							)}
						</span>
					);

					const labels = (
						<span className="flex min-w-0 flex-1 flex-col text-left">
							<span className="flex flex-wrap items-center gap-2">
								<span
									className={cn(
										"text-sm font-medium",
										isCurrent || isCompleted
											? "text-foreground"
											: isAvailable
												? "text-foreground/80"
												: "text-muted-foreground",
									)}
								>
									{step.title}
								</span>
								{!isAvailable ? (
									<Badge
										variant="outline"
										className="text-[10px] font-medium text-muted-foreground"
									>
										Coming soon
									</Badge>
								) : null}
							</span>
							{step.description ? (
								<span className="text-xs text-muted-foreground">
									{step.description}
								</span>
							) : null}
						</span>
					);

					return (
						<li
							key={step.key}
							aria-current={isCurrent ? "step" : undefined}
							aria-disabled={!isAvailable ? "true" : undefined}
							aria-label={
								!isAvailable
									? `${index + 1}. ${step.title}, coming soon`
									: undefined
							}
							className={cn(
								"flex items-center gap-3 rounded-xl px-2 py-1.5",
								isCurrent && "bg-muted/50",
								!isAvailable && "opacity-75",
								orientation === "horizontal" &&
									index < steps.length - 1 &&
									"lg:flex-1 lg:after:h-px lg:after:flex-1 lg:after:bg-border lg:after:content-['']",
							)}
						>
							{isClickable ? (
								<button
									type="button"
									onClick={() => onStepSelect?.(index)}
									className="flex w-full items-center gap-3 rounded-lg p-1 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
								>
									{indicator}
									{labels}
								</button>
							) : (
								<div className="flex w-full items-center gap-3 p-1">
									{indicator}
									{labels}
								</div>
							)}
						</li>
					);
				})}
			</ol>
		</nav>
	);
}

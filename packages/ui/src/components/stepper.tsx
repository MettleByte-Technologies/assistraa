"use client";

import { IconCheck } from "@tabler/icons-react";
import { Badge } from "@workspace/ui/components/badge";
import { cn } from "@workspace/ui/lib/utils";
import type { ReactNode } from "react";

export interface StepperStepItem {
	key: string;
	title: string;
	description?: string;
	available?: boolean;
	href?: string;
}

interface StepperProps {
	steps: readonly StepperStepItem[];
	currentStepIndex: number;
	onStepSelect?: (index: number) => void;
	renderStepLink?: (args: {
		href: string;
		className: string;
		children: ReactNode;
	}) => ReactNode;
	allowFreeNavigation?: boolean;
	orientation?: "horizontal" | "vertical";
	variant?: "default" | "reports";
	className?: string;
}

export function Stepper({
	steps,
	currentStepIndex,
	onStepSelect,
	renderStepLink,
	allowFreeNavigation = false,
	orientation = "horizontal",
	variant = "default",
	className,
}: StepperProps) {
	if (variant === "reports") {
		const activeStep = steps[currentStepIndex] ?? steps[0];
		const totalSteps = Math.max(1, steps.length);
		const progressPct = ((currentStepIndex + 1) / totalSteps) * 100;

		return (
			<nav aria-label="Progress" className={cn("w-full", className)}>
				<div className="flex flex-col gap-2 rounded-xl border border-border bg-card px-4 py-3 lg:hidden">
					<div className="flex items-center justify-between gap-2 text-xs font-medium text-foreground">
						<span>
							Step {currentStepIndex + 1} of {totalSteps} -{" "}
							{activeStep?.title ?? ""}
						</span>
						<span className="tabular-nums text-muted-foreground">
							{Math.round(progressPct)}%
						</span>
					</div>
					<div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
						<div
							className="h-full rounded-full bg-primary transition-all duration-200"
							style={{ width: `${progressPct}%` }}
						/>
					</div>
				</div>

				<ol className="hidden lg:flex lg:items-center lg:justify-between lg:gap-2">
					{steps.map((step, index) => {
						const isAvailable = step.available !== false;
						const isCurrent = isAvailable && index === currentStepIndex;
						const isCompleted = isAvailable && index < currentStepIndex;
						const stepContent = (
							<>
								<span
									className={cn(
										"flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums transition-colors",
										isCompleted &&
											"border-primary bg-primary text-primary-foreground",
										isCurrent &&
											"border-primary bg-primary text-primary-foreground shadow-xs",
										!isCompleted &&
											!isCurrent &&
											"border-border bg-muted text-muted-foreground",
									)}
								>
									{isCompleted ? (
										<IconCheck className="size-3.5" aria-hidden="true" />
									) : (
										index + 1
									)}
								</span>
								<span className="flex items-center gap-1.5 whitespace-nowrap">
									<span
										className={cn(
											"text-xs font-medium",
											isCurrent || isCompleted
												? "text-foreground"
												: "text-muted-foreground",
										)}
									>
										{step.title}
									</span>
									{!isAvailable ? (
										<Badge
											variant="outline"
											className="px-1.5 py-0 text-[10px] font-medium text-muted-foreground"
										>
											Coming soon
										</Badge>
									) : null}
								</span>
							</>
						);

						const linkHref =
							isCompleted && isAvailable && step.href ? step.href : undefined;
						const isClickable =
							Boolean(onStepSelect) &&
							isAvailable &&
							(allowFreeNavigation || isCompleted);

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
									"flex items-center gap-2.5",
									index < steps.length - 1 &&
										"flex-1 after:mx-2 after:h-px after:flex-1 after:bg-border after:content-['']",
								)}
							>
								{linkHref && renderStepLink ? (
									renderStepLink({
										href: linkHref,
										className:
											"flex items-center gap-2.5 rounded-lg px-1 py-0.5 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
										children: stepContent,
									})
								) : isClickable ? (
									<button
										type="button"
										onClick={() => onStepSelect?.(index)}
										className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-0.5 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
									>
										{stepContent}
									</button>
								) : (
									stepContent
								)}
							</li>
						);
					})}
				</ol>
			</nav>
		);
	}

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

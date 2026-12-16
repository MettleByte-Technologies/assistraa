"use client";

import { Card } from "@workspace/ui/components/card";
import {
	Stepper,
	type StepperStepItem,
} from "@workspace/ui/components/stepper";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";

export const REPORT_WIZARD_STEPS: readonly StepperStepItem[] = [
	{ key: "create", title: "Create Report", available: true },
	{ key: "review", title: "Review Orders", available: true },
	{ key: "costs", title: "Verify Costs", available: true },
	{ key: "fixed", title: "Fixed Costs", available: true },
	{ key: "reports", title: "Reports", available: true },
];

interface ReportWizardShellProps {
	pageTitle?: string;
	currentStepIndex?: number;
	reportId?: string;
	maxWidthClassName?: string;
	cardClassName?: string;
	children: ReactNode;
}

export function ReportWizardShell({
	pageTitle = "Create Report",
	currentStepIndex = 0,
	reportId,
	maxWidthClassName = "max-w-4xl",
	cardClassName = "max-w-3xl",
	children,
}: ReportWizardShellProps) {
	const steps = reportId
		? REPORT_WIZARD_STEPS.map((step) => {
				if (step.key === "review") {
					return { ...step, href: `/reports/${reportId}` };
				}
				if (step.key === "costs") {
					return { ...step, href: `/reports/${reportId}/costs` };
				}
				if (step.key === "fixed") {
					return { ...step, href: `/reports/${reportId}/fixed-costs` };
				}
				return step;
			})
		: REPORT_WIZARD_STEPS;

	return (
		<div className="flex flex-col gap-6">
			<PageHeader title={pageTitle} />

			<div
				className={`mx-auto flex w-full ${maxWidthClassName} flex-col gap-6`}
			>
				<Stepper
					variant="reports"
					steps={steps}
					currentStepIndex={currentStepIndex}
					renderStepLink={({ href, className, children: linkChildren }) => (
						<Link href={href} className={className}>
							{linkChildren}
						</Link>
					)}
				/>
				<Card className={`mx-auto w-full ${cardClassName} p-6 sm:p-8`}>
					{children}
				</Card>
			</div>
		</div>
	);
}

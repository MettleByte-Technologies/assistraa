"use client";

import { Card } from "@workspace/ui/components/card";
import {
	Stepper,
	type StepperStepItem,
} from "@workspace/ui/components/stepper";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";

export const REPORT_WIZARD_STEPS: readonly StepperStepItem[] = [
	{ key: "create", title: "Create Report", available: true },
	{ key: "review", title: "Review Orders", available: false },
	{ key: "costs", title: "Verify Costs", available: false },
	{ key: "fixed", title: "Fixed Costs", available: false },
	{ key: "reports", title: "Reports", available: false },
];

interface ReportWizardShellProps {
	pageTitle?: string;
	currentStepIndex?: number;
	maxWidthClassName?: string;
	cardClassName?: string;
	children: ReactNode;
}

export function ReportWizardShell({
	pageTitle = "Create Report",
	currentStepIndex = 0,
	maxWidthClassName = "max-w-4xl",
	cardClassName = "max-w-3xl",
	children,
}: ReportWizardShellProps) {
	return (
		<div className="flex flex-col gap-6">
			<PageHeader title={pageTitle} />

			<div
				className={`mx-auto flex w-full ${maxWidthClassName} flex-col gap-6`}
			>
				<Stepper
					variant="reports"
					steps={REPORT_WIZARD_STEPS}
					currentStepIndex={currentStepIndex}
				/>
				<Card className={`mx-auto w-full ${cardClassName} p-6 sm:p-8`}>
					{children}
				</Card>
			</div>
		</div>
	);
}

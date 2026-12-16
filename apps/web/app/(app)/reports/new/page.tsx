import { ReportCreateForm } from "@/features/reports/components/report-create-form";
import { ReportWizardShell } from "@/features/reports/components/report-wizard-shell";

export default function NewReportPage() {
	return (
		<ReportWizardShell pageTitle="Create Report" currentStepIndex={0}>
			<ReportCreateForm />
		</ReportWizardShell>
	);
}

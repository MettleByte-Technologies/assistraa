import { Suspense } from "react";
import { ReportCostsScreen } from "@/features/reports/components/report-costs-screen";

export default async function ReportCostsPage({
	params,
}: {
	params: Promise<{ reportId: string }>;
}) {
	const { reportId } = await params;
	return (
		<Suspense>
			<ReportCostsScreen reportId={reportId} />
		</Suspense>
	);
}

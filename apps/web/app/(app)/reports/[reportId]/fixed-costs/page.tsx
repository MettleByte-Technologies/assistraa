import { Suspense } from "react";
import { ReportFixedCostsScreen } from "@/features/reports/components/report-fixed-costs-screen";

export default async function ReportFixedCostsPage({
	params,
}: {
	params: Promise<{ reportId: string }>;
}) {
	const { reportId } = await params;
	return (
		<Suspense>
			<ReportFixedCostsScreen reportId={reportId} />
		</Suspense>
	);
}

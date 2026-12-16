import { Suspense } from "react";
import { ReportReviewScreen } from "@/features/reports/components/report-review-screen";

export default async function ReportDetailPage({
	params,
}: {
	params: Promise<{ reportId: string }>;
}) {
	const { reportId } = await params;
	return (
		<Suspense>
			<ReportReviewScreen reportId={reportId} />
		</Suspense>
	);
}

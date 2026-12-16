import { ReportImportSession } from "@/features/reports/components/report-import-session";

export default async function ReportImportPage({
	params,
}: {
	params: Promise<{ reportId: string; importId: string }>;
}) {
	const { reportId, importId } = await params;
	return <ReportImportSession reportId={reportId} importId={importId} />;
}

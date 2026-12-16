import type { ReportImportStatus, ReportStatus } from "@workspace/shared";

/**
 * Resolves the entry route for a report based on its status and latest import.
 */
export function getReportEntryHref(report: {
	id: string;
	status: ReportStatus;
	latestImport?: { id: string; status: ReportImportStatus } | null;
}): string {
	if (report.status === "DONE") {
		return "/reports";
	}
	if (report.latestImport === null) {
		return "/reports/new";
	}
	if (report.latestImport && report.latestImport.status !== "COMPLETED") {
		return `/reports/${report.id}/import/${report.latestImport.id}`;
	}
	return `/reports/${report.id}`;
}

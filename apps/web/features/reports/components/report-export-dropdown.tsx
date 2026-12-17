"use client";

import { ArrowDown2Icon, ExportIcon } from "@assistra/icons";
import type { ReportStatus } from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { toast } from "@workspace/ui/components/toast";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { useState } from "react";
import { requestReportExportTicket } from "../api";
import { toReportExportError } from "../errors";

interface ReportExportDropdownProps {
	workspaceId: string;
	reportId: string;
	reportName: string;
	status: ReportStatus;
}

function ExportSpinner() {
	return (
		<svg
			aria-hidden="true"
			className="size-3.5 animate-spin"
			viewBox="0 0 24 24"
			fill="none"
		>
			<circle
				className="opacity-25"
				cx="12"
				cy="12"
				r="10"
				stroke="currentColor"
				strokeWidth="3"
			/>
			<path
				className="opacity-75"
				fill="currentColor"
				d="M4 12a8 8 0 0 1 8-8v3a5 5 0 0 0-5 5H4z"
			/>
		</svg>
	);
}

function triggerBrowserDownload(url: string): void {
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.style.display = "none";
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
}

export function ReportExportDropdown({
	workspaceId,
	reportId,
	reportName,
	status,
}: ReportExportDropdownProps) {
	const [exportingFormat, setExportingFormat] = useState<"csv" | "pdf" | null>(
		null,
	);
	const [announcement, setAnnouncement] = useState("");

	if (status !== "DONE") {
		return (
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							type="button"
							variant="outline"
							size="sm"
							aria-disabled="true"
							aria-label={`Export ${reportName} (Save the report to export it)`}
							className="h-8 cursor-not-allowed gap-1.5 opacity-50"
							onClick={(e) => {
								e.preventDefault();
								e.stopPropagation();
							}}
						>
							<ExportIcon className="size-3.5" />
							<span>Export</span>
						</Button>
					}
				/>
				<TooltipContent>Save the report to export it</TooltipContent>
			</Tooltip>
		);
	}

	const isExporting = exportingFormat !== null;

	const handleExport = async (format: "csv" | "pdf") => {
		if (isExporting || !workspaceId) return;
		setExportingFormat(format);
		setAnnouncement("Preparing your download");
		toast.add({ title: "Preparing your download", type: "info" });

		try {
			const { url } = await requestReportExportTicket(
				workspaceId,
				reportId,
				format,
			);
			triggerBrowserDownload(url);
			setAnnouncement("Download started");
			toast.add({ title: "Download started", type: "success" });
		} catch (error) {
			const message = toReportExportError(error);
			setAnnouncement(message);
			toast.add({ title: message, type: "error" });
		} finally {
			setExportingFormat(null);
		}
	};

	return (
		<div className="inline-flex items-center">
			<span className="sr-only" aria-live="polite">
				{announcement}
			</span>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={isExporting}
							aria-busy={isExporting}
							aria-label={`Export ${reportName}`}
							className="h-8 gap-1.5"
							onClick={(e) => e.stopPropagation()}
						>
							{isExporting ? (
								<ExportSpinner />
							) : (
								<ExportIcon className="size-3.5" />
							)}
							<span>{isExporting ? "Exporting..." : "Export"}</span>
							{/* <ArrowDown2Icon className="size-3" /> */}
						</Button>
					}
				/>
				<DropdownMenuContent align="end">
					<DropdownMenuItem
						disabled={isExporting}
						onClick={(e) => {
							e.stopPropagation();
							void handleExport("pdf");
						}}
					>
						{exportingFormat === "pdf" ? (
							<ExportSpinner />
						) : (
							<ExportIcon className="size-3.5" />
						)}
						<span>Export as PDF</span>
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={isExporting}
						onClick={(e) => {
							e.stopPropagation();
							void handleExport("csv");
						}}
					>
						{exportingFormat === "csv" ? (
							<ExportSpinner />
						) : (
							<ExportIcon className="size-3.5" />
						)}
						<span>Export as CSV</span>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}

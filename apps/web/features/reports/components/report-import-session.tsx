"use client";

import { RefreshIcon } from "@assistra/icons";
import { IconCheck, IconLoader2 } from "@tabler/icons-react";
import {
	REPORT_FINALIZE_PHASES,
	type ReportImportErrorCode,
} from "@workspace/shared";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@workspace/ui/components/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Progress } from "@workspace/ui/components/progress";
import { Skeleton } from "@workspace/ui/components/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useCurrentUser } from "@/features/auth/hooks";
import { toReportApiError } from "../errors";
import {
	useCancelReportImportMutation,
	useFinalizeReportImportMutation,
	useReportImportQuery,
	useReportQuery,
	useSkipMissingSkusMutation,
} from "../hooks";
import {
	REPORT_FAILURE_CODE_LABELS,
	REPORT_IMPORT_ERROR_LABELS,
	REPORT_IMPORT_FIELD_META,
	REPORT_IMPORT_PHASE_LABELS,
	REPORT_IMPORT_STATUS_LABELS,
} from "../labels";
import {
	abortUploadSession,
	getUploadSession,
	subscribeUploadSessions,
} from "../upload-session";
import { MissingSkuModal } from "./missing-sku-modal";
import { ReportCreateForm } from "./report-create-form";
import { ReportWizardShell } from "./report-wizard-shell";

interface ReportImportSessionProps {
	reportId: string;
	importId: string;
}

function formatElapsed(startedAtIso: string, nowMs: number): string {
	const startedMs = Date.parse(startedAtIso);
	if (Number.isNaN(startedMs)) return "00:00";
	const totalSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function getErrorLabel(code: string): string {
	if (code in REPORT_IMPORT_ERROR_LABELS) {
		return REPORT_IMPORT_ERROR_LABELS[code as ReportImportErrorCode];
	}
	return code;
}

function getFieldLabel(field: string): string {
	if (field in REPORT_IMPORT_FIELD_META) {
		return REPORT_IMPORT_FIELD_META[
			field as keyof typeof REPORT_IMPORT_FIELD_META
		].label;
	}
	return field;
}

export function ReportImportSession({
	reportId,
	importId,
}: ReportImportSessionProps) {
	const router = useRouter();
	const { data: user, isLoading: isUserLoading } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const uploadSession = useSyncExternalStore(
		subscribeUploadSessions,
		() => getUploadSession(importId),
		() => undefined,
	);

	const {
		data: importDto,
		isLoading,
		isError,
		error,
		isReconnecting,
		refetch,
	} = useReportImportQuery(workspaceId, reportId, importId);

	const [retryMode, setRetryMode] = useState(false);
	const [skipConfirmOpen, setSkipConfirmOpen] = useState(false);
	const [missingSkuModalOpen, setMissingSkuModalOpen] = useState(false);
	const [actionError, setActionError] = useState<string | null>(null);
	const [elapsedNow, setElapsedNow] = useState(() => Date.now());
	const [announcedPhase, setAnnouncedPhase] = useState<string>("");

	const shouldLoadReport =
		retryMode ||
		importDto?.status === "FAILED" ||
		importDto?.status === "READY";
	const { data: reportDto, isLoading: isReportLoading } = useReportQuery(
		workspaceId,
		reportId,
		{ enabled: shouldLoadReport },
	);

	const cancelMutation = useCancelReportImportMutation(
		workspaceId ?? "",
		reportId,
		importId,
	);
	const finalizeMutation = useFinalizeReportImportMutation(
		workspaceId ?? "",
		reportId,
		importId,
	);
	const skipMutation = useSkipMissingSkusMutation(
		workspaceId ?? "",
		reportId,
		importId,
	);

	// Warn before leaving ONLY while the browser XHR upload is actively running
	useEffect(() => {
		if (uploadSession?.status !== "uploading") return;
		const handler = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", handler);
		return () => window.removeEventListener("beforeunload", handler);
	}, [uploadSession?.status]);

	// Redirect to empty /reports/new when cancelled (unless switching to retry mode)
	useEffect(() => {
		if (importDto?.status === "CANCELLED" && !retryMode) {
			router.replace("/reports/new");
		}
	}, [importDto?.status, retryMode, router]);

	// Tick elapsed timer during FINALIZING
	useEffect(() => {
		if (importDto?.status !== "FINALIZING") return;
		setElapsedNow(Date.now());
		const timer = setInterval(() => {
			setElapsedNow(Date.now());
		}, 1000);
		return () => clearInterval(timer);
	}, [importDto?.status]);

	// Announce phase changes only (not timer or row ticks)
	useEffect(() => {
		if (importDto?.status !== "FINALIZING") return;
		const phase = importDto.phase;
		if (!phase) return;
		const label =
			phase in REPORT_IMPORT_PHASE_LABELS
				? REPORT_IMPORT_PHASE_LABELS[
						phase as keyof typeof REPORT_IMPORT_PHASE_LABELS
					]
				: phase;
		setAnnouncedPhase(`Current step: ${label}`);
	}, [importDto?.status, importDto?.phase]);

	const handleCancel = async () => {
		setActionError(null);
		abortUploadSession(importId);
		try {
			await cancelMutation.mutateAsync();
			router.replace("/reports/new");
		} catch (err) {
			setActionError(toReportApiError(err).userMessage);
		}
	};

	const handleChooseAnotherFile = async () => {
		setActionError(null);
		try {
			await cancelMutation.mutateAsync();
			setRetryMode(true);
		} catch (err) {
			setActionError(toReportApiError(err).userMessage);
		}
	};

	const handleFinalize = async () => {
		setActionError(null);
		try {
			await finalizeMutation.mutateAsync();
		} catch (err) {
			setActionError(toReportApiError(err).userMessage);
		}
	};

	const handleConfirmSkip = async () => {
		setActionError(null);
		try {
			await skipMutation.mutateAsync();
			setSkipConfirmOpen(false);
		} catch (err) {
			setActionError(toReportApiError(err).userMessage);
		}
	};

	const showLoading = isUserLoading || (Boolean(workspaceId) && isLoading);

	const readyRows = useMemo(() => {
		if (!importDto) return 0;
		return Math.max(
			0,
			importDto.totalRows - importDto.invalidRows - importDto.skippedRows,
		);
	}, [importDto]);

	const statusEntries = useMemo(
		() =>
			Object.entries(importDto?.statusCounts ?? {}).sort((a, b) => b[1] - a[1]),
		[importDto?.statusCounts],
	);

	const errorEntries = useMemo(
		() =>
			Object.entries(importDto?.errorCounts ?? {}).sort((a, b) => b[1] - a[1]),
		[importDto?.errorCounts],
	);

	const sampleErrors = useMemo(
		() => (importDto?.errorSamples ?? []).slice(0, 10),
		[importDto?.errorSamples],
	);

	if (retryMode) {
		return (
			<ReportWizardShell pageTitle="Create Report" currentStepIndex={0}>
				{isReportLoading || !reportDto ? (
					<div className="flex flex-col gap-4">
						<Skeleton className="h-6 w-48" />
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
					</div>
				) : (
					<ReportCreateForm
						lockedReport={reportDto}
						previousImportId={importId}
					/>
				)}
			</ReportWizardShell>
		);
	}

	const effectiveStatus =
		importDto?.status === "UPLOADING" &&
		(!uploadSession || uploadSession.status === "error")
			? "FAILED"
			: importDto?.status;

	const failureText = (() => {
		if (uploadSession?.errorMessage) return uploadSession.errorMessage;
		if (
			importDto?.failureCode &&
			importDto.failureCode in REPORT_FAILURE_CODE_LABELS
		) {
			return REPORT_FAILURE_CODE_LABELS[importDto.failureCode];
		}
		if (importDto?.status === "UPLOADING" && !uploadSession) {
			return "The upload was interrupted because the page was reloaded or closed before finishing.";
		}
		return (
			importDto?.failureMessage ??
			"The import failed. Please try uploading your file again."
		);
	})();

	return (
		<ReportWizardShell pageTitle="Create Report" currentStepIndex={0}>
			{isReconnecting ? (
				<Alert variant="warning" className="mb-4">
					<AlertTitle>Reconnecting...</AlertTitle>
					<AlertDescription>
						Connection interrupted. Retrying automatically to fetch the latest
						import status.
					</AlertDescription>
				</Alert>
			) : null}

			{actionError ? (
				<Alert variant="destructive" className="mb-4">
					<AlertTitle>Action failed</AlertTitle>
					<AlertDescription>{actionError}</AlertDescription>
				</Alert>
			) : null}

			{showLoading ? (
				<div className="flex flex-col gap-4">
					<Skeleton className="h-6 w-48" />
					<Skeleton className="h-4 w-full" />
					<Skeleton className="h-24 w-full" />
				</div>
			) : isError && !importDto ? (
				<div className="flex flex-col gap-4">
					<Alert variant="destructive">
						<AlertTitle>Unable to load import</AlertTitle>
						<AlertDescription>
							{toReportApiError(error).userMessage}
						</AlertDescription>
					</Alert>
					<div className="flex items-center gap-3">
						<Button type="button" variant="outline" onClick={() => refetch()}>
							<RefreshIcon className="size-4" />
							Retry
						</Button>
						<Button
							nativeButton={false}
							variant="ghost"
							render={<Link href="/reports" />}
						>
							Back to reports
						</Button>
					</div>
				</div>
			) : importDto && effectiveStatus === "UPLOADING" ? (
				<div className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="type-h2 text-foreground">Uploading CSV</h2>
						<p className="text-sm text-muted-foreground">
							Keep this tab open until your CSV file finishes uploading and
							validating.
						</p>
					</div>

					<div className="flex flex-col gap-2">
						<div className="flex items-center justify-between text-sm">
							<span className="font-medium text-foreground">
								Upload progress
							</span>
							<span className="tabular-nums text-muted-foreground">
								{uploadSession?.percent ?? 0}%
							</span>
						</div>
						<Progress
							value={uploadSession?.percent ?? 0}
							aria-label="CSV upload progress"
						/>
						<p className="text-xs text-muted-foreground tabular-nums">
							Rows checked: {importDto.processedRows.toLocaleString()}
						</p>
					</div>

					<div className="flex justify-end">
						<Button
							type="button"
							variant="outline"
							disabled={cancelMutation.isPending}
							onClick={() => void handleCancel()}
						>
							{cancelMutation.isPending ? "Cancelling..." : "Cancel import"}
						</Button>
					</div>
				</div>
			) : importDto && effectiveStatus === "NEEDS_SKUS" ? (
				<div className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="type-h2 text-foreground">
							{importDto.blankSkuRows.toLocaleString()} orders have no SKU
						</h2>
						<p className="text-sm text-muted-foreground">
							Some rows in your CSV have a blank SKU. Add the missing SKUs now,
							or skip those orders so they are not imported.
						</p>
					</div>

					<Alert variant="warning">
						<AlertTitle>Action needed before importing</AlertTitle>
						<AlertDescription>
							Rows without a SKU cannot be matched to catalog products. You can
							fill them in by product and variant, or skip them.
						</AlertDescription>
					</Alert>

					<div className="flex flex-wrap items-center justify-between gap-3">
						<Button
							type="button"
							variant="ghost"
							disabled={cancelMutation.isPending}
							onClick={() => void handleCancel()}
						>
							Cancel import
						</Button>
						<div className="flex flex-wrap items-center gap-2">
							<Button
								type="button"
								variant="outline"
								disabled={skipMutation.isPending}
								onClick={() => setSkipConfirmOpen(true)}
							>
								Skip them
							</Button>
							<Button
								type="button"
								onClick={() => setMissingSkuModalOpen(true)}
							>
								Add SKUs
							</Button>
						</div>
					</div>
				</div>
			) : importDto && effectiveStatus === "READY" ? (
				<div className="flex flex-col gap-6">
					<div className="flex flex-col gap-1">
						<h2 className="type-h2 text-foreground">Review upload summary</h2>
						<p className="text-sm text-muted-foreground">
							Check row counts, order statuses, and any validation issues before
							importing orders.
						</p>
					</div>

					<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
						<div className="rounded-xl border border-border bg-muted/20 p-3">
							<p className="text-xs text-muted-foreground">Rows read</p>
							<p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
								{importDto.totalRows.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border bg-muted/20 p-3">
							<p className="text-xs text-muted-foreground">Ready to import</p>
							<p className="mt-1 text-lg font-semibold text-primary tabular-nums">
								{readyRows.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border bg-muted/20 p-3">
							<p className="text-xs text-muted-foreground">Invalid</p>
							<p className="mt-1 text-lg font-semibold text-destructive tabular-nums">
								{importDto.invalidRows.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border bg-muted/20 p-3">
							<p className="text-xs text-muted-foreground">Skipped</p>
							<p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
								{importDto.skippedRows.toLocaleString()}
							</p>
						</div>
					</div>

					{readyRows === 0 ? (
						<Alert variant="warning">
							<AlertTitle>No valid rows ready to import</AlertTitle>
							<AlertDescription>
								All rows in this file were either invalid or skipped. Choose
								another CSV file to continue.
							</AlertDescription>
						</Alert>
					) : null}

					{statusEntries.length > 0 ? (
						<div className="flex flex-col gap-2">
							<div className="flex flex-col gap-0.5">
								<h3 className="text-sm font-semibold text-foreground">
									Order statuses found
								</h3>
								<p className="text-xs text-muted-foreground">
									&quot;Cancelled&quot; and &quot;Canceled&quot; are treated as
									cancelled and subtract from sales. All other statuses count
									normally.
								</p>
							</div>
							<div className="flex flex-wrap gap-2">
								{statusEntries.map(([statusText, count]) => (
									<Badge
										key={statusText}
										variant="secondary"
										className="gap-1.5 px-2.5 py-1 text-xs"
									>
										<span>{statusText}</span>
										<span className="font-semibold tabular-nums">
											{count.toLocaleString()}
										</span>
									</Badge>
								))}
							</div>
						</div>
					) : null}

					{errorEntries.length > 0 ? (
						<div className="flex flex-col gap-3">
							<h3 className="text-sm font-semibold text-foreground">
								Validation errors
							</h3>
							<div className="flex flex-col gap-1.5 rounded-xl border border-border p-3">
								{errorEntries.map(([code, count]) => (
									<div
										key={code}
										className="flex items-center justify-between gap-2 text-xs"
									>
										<span className="text-foreground">
											{getErrorLabel(code)}
										</span>
										<span className="font-semibold text-destructive tabular-nums">
											{count.toLocaleString()}
										</span>
									</div>
								))}
							</div>

							{sampleErrors.length > 0 ? (
								<div className="overflow-x-auto rounded-xl border border-border">
									<Table>
										<TableHeader>
											<TableRow className="bg-muted/50 hover:bg-muted/50">
												<TableHead>Row</TableHead>
												<TableHead>Field</TableHead>
												<TableHead>Reason</TableHead>
											</TableRow>
										</TableHeader>
										<TableBody>
											{sampleErrors.map((sample) => (
												<TableRow
													key={`${sample.row}-${sample.field}-${sample.code}`}
												>
													<TableCell className="tabular-nums">
														{sample.row.toLocaleString()}
													</TableCell>
													<TableCell>{getFieldLabel(sample.field)}</TableCell>
													<TableCell className="text-muted-foreground">
														{getErrorLabel(sample.code)}
													</TableCell>
												</TableRow>
											))}
										</TableBody>
									</Table>
								</div>
							) : null}
						</div>
					) : null}

					<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
						<Button
							type="button"
							variant="ghost"
							disabled={cancelMutation.isPending || finalizeMutation.isPending}
							onClick={() => void handleCancel()}
						>
							Cancel import
						</Button>
						<div className="flex flex-wrap items-center gap-2">
							{readyRows === 0 ? (
								<Button
									type="button"
									variant="outline"
									disabled={cancelMutation.isPending}
									onClick={() => void handleChooseAnotherFile()}
								>
									Choose another file
								</Button>
							) : null}
							<Button
								type="button"
								disabled={readyRows === 0 || finalizeMutation.isPending}
								onClick={() => void handleFinalize()}
							>
								{finalizeMutation.isPending
									? "Starting import..."
									: "Import orders"}
							</Button>
						</div>
					</div>
				</div>
			) : importDto && effectiveStatus === "FINALIZING" ? (
				<div className="flex flex-col gap-5">
					<div className="flex flex-wrap items-start justify-between gap-2">
						<div className="flex flex-col gap-1">
							<h2 className="type-h2 text-foreground">Importing orders</h2>
							<p className="text-sm text-muted-foreground">
								Leaving this page does not stop the import. You can come back
								anytime to check progress.
							</p>
						</div>
						<span className="rounded-lg border border-border bg-muted/30 px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
							Elapsed {formatElapsed(importDto.startedAt, elapsedNow)}
						</span>
					</div>

					<Progress indeterminate aria-label="Finalizing order import" />

					<p aria-live="polite" className="sr-only">
						{announcedPhase}
					</p>

					<ol className="flex flex-col gap-2.5 rounded-xl border border-border bg-muted/10 p-4">
						{REPORT_FINALIZE_PHASES.map((phase) => {
							const currentIdx = REPORT_FINALIZE_PHASES.indexOf(
								importDto.phase as (typeof REPORT_FINALIZE_PHASES)[number],
							);
							const phaseIdx = REPORT_FINALIZE_PHASES.indexOf(phase);
							const isDone = currentIdx > phaseIdx;
							const isCurrent = currentIdx === phaseIdx;
							return (
								<li key={phase} className="flex items-center gap-3 text-sm">
									<span
										className={cn(
											"flex size-6 shrink-0 items-center justify-center rounded-full border",
											isDone &&
												"border-primary bg-primary text-primary-foreground",
											isCurrent && "border-primary bg-primary/10 text-primary",
											!isDone &&
												!isCurrent &&
												"border-border bg-muted text-muted-foreground",
										)}
									>
										{isDone ? (
											<IconCheck className="size-3.5" aria-hidden="true" />
										) : isCurrent ? (
											<IconLoader2
												className="size-3.5 animate-spin"
												aria-hidden="true"
											/>
										) : (
											<span className="size-1.5 rounded-full bg-current" />
										)}
									</span>
									<span
										className={cn(
											isDone || isCurrent
												? "font-medium text-foreground"
												: "text-muted-foreground",
										)}
									>
										{REPORT_IMPORT_PHASE_LABELS[phase]}
									</span>
								</li>
							);
						})}
					</ol>
				</div>
			) : importDto && effectiveStatus === "COMPLETED" ? (
				<div className="flex flex-col gap-6">
					<div className="flex flex-col gap-1">
						<h2 className="type-h2 text-foreground">Import complete</h2>
						<p className="text-sm text-muted-foreground">
							Your CSV orders have been processed for this report.
						</p>
					</div>

					<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
						<div className="rounded-xl border border-border bg-muted/20 p-3">
							<p className="text-xs text-muted-foreground">Imported orders</p>
							<p className="mt-1 text-lg font-semibold text-primary tabular-nums">
								{importDto.importedRows.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border bg-muted/20 p-3">
							<p className="text-xs text-muted-foreground">
								Duplicates (in file)
							</p>
							<p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
								{importDto.duplicateInFileRows.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border bg-muted/20 p-3">
							<p className="text-xs text-muted-foreground">
								Duplicates (existing)
							</p>
							<p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
								{importDto.duplicateExistingRows.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border bg-muted/20 p-3">
							<p className="text-xs text-muted-foreground">
								Skipped (missing SKU)
							</p>
							<p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
								{importDto.skippedRows.toLocaleString()}
							</p>
						</div>
					</div>

					<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
						<div className="rounded-xl border border-border p-3">
							<p className="text-xs text-muted-foreground">Invalid rows</p>
							<p className="mt-1 text-base font-semibold text-destructive tabular-nums">
								{importDto.invalidRows.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border p-3">
							<p className="text-xs text-muted-foreground">
								New products created
							</p>
							<p className="mt-1 text-base font-semibold text-foreground tabular-nums">
								{importDto.createdProducts.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border p-3">
							<p className="text-xs text-muted-foreground">
								New variants created
							</p>
							<p className="mt-1 text-base font-semibold text-foreground tabular-nums">
								{importDto.createdVariants.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border p-3">
							<p className="text-xs text-muted-foreground">
								Fulfillment fallback (FBM)
							</p>
							<p className="mt-1 text-base font-semibold text-foreground tabular-nums">
								{importDto.fulfillmentFallbackRows.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border p-3">
							<p className="text-xs text-muted-foreground">Multi-price SKUs</p>
							<p className="mt-1 text-base font-semibold text-foreground tabular-nums">
								{importDto.multiPriceSkus.toLocaleString()}
							</p>
						</div>
						<div className="rounded-xl border border-border p-3">
							<p className="text-xs text-muted-foreground">Total rows read</p>
							<p className="mt-1 text-base font-semibold text-foreground tabular-nums">
								{importDto.totalRows.toLocaleString()}
							</p>
						</div>
					</div>

					{statusEntries.length > 0 ? (
						<div className="flex flex-col gap-2">
							<h3 className="text-sm font-semibold text-foreground">
								Status breakdown
							</h3>
							<div className="flex flex-wrap gap-2">
								{statusEntries.map(([statusText, count]) => (
									<Badge
										key={statusText}
										variant="secondary"
										className="gap-1.5 px-2.5 py-1 text-xs"
									>
										<span>{statusText}</span>
										<span className="font-semibold tabular-nums">
											{count.toLocaleString()}
										</span>
									</Badge>
								))}
							</div>
						</div>
					) : null}

					<Alert variant="info">
						<AlertTitle>Ready for review</AlertTitle>
						<AlertDescription>
							Continue to Step 2 to review imported orders. Variant cost
							verification and fixed expenses steps are coming next.
						</AlertDescription>
					</Alert>

					<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
						<Button
							nativeButton={false}
							variant="outline"
							render={<Link href="/reports" />}
						>
							Back to reports
						</Button>
						<Button
							nativeButton={false}
							render={<Link href={`/reports/${reportId}`} />}
						>
							Review orders
						</Button>
					</div>
				</div>
			) : importDto && effectiveStatus === "FAILED" ? (
				<div className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="type-h2 text-foreground">Import failed</h2>
						<p className="text-sm text-muted-foreground">
							You can try uploading a file again for this same report, or return
							to the reports list.
						</p>
					</div>

					<Alert variant="destructive">
						<AlertTitle>What happened</AlertTitle>
						<AlertDescription>{failureText}</AlertDescription>
					</Alert>

					<div className="flex flex-wrap items-center justify-between gap-3">
						<Button
							nativeButton={false}
							variant="ghost"
							render={<Link href="/reports" />}
						>
							Back to reports
						</Button>
						<Button type="button" onClick={() => setRetryMode(true)}>
							Try again
						</Button>
					</div>
				</div>
			) : importDto ? (
				<div className="flex flex-col gap-3">
					<h2 className="type-h2 text-foreground">
						{REPORT_IMPORT_STATUS_LABELS[importDto.status]}
					</h2>
				</div>
			) : null}

			<AlertDialog open={skipConfirmOpen} onOpenChange={setSkipConfirmOpen}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Skip orders without a SKU?</AlertDialogTitle>
						<AlertDialogDescription>
							{importDto
								? `${importDto.blankSkuRows.toLocaleString()} orders with a missing SKU will be marked as skipped and will not be imported.`
								: "Orders with a missing SKU will not be imported."}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={skipMutation.isPending}>
							Cancel
						</AlertDialogCancel>
						<AlertDialogAction
							disabled={skipMutation.isPending}
							onClick={() => void handleConfirmSkip()}
						>
							{skipMutation.isPending ? "Skipping..." : "Skip orders"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			{workspaceId && importDto ? (
				<MissingSkuModal
					open={missingSkuModalOpen}
					onOpenChange={setMissingSkuModalOpen}
					workspaceId={workspaceId}
					reportId={reportId}
					importId={importId}
					blankSkuRows={importDto.blankSkuRows}
					onRequestSkipRemaining={() => {
						setMissingSkuModalOpen(false);
						setSkipConfirmOpen(true);
					}}
					onCompletedToReady={() => {
						void refetch();
					}}
				/>
			) : null}
		</ReportWizardShell>
	);
}

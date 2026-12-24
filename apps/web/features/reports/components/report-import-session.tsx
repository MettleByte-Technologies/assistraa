"use client";

import { RefreshIcon } from "@assistra/icons";
import { IconCheck, IconLoader2 } from "@tabler/icons-react";
import {
	isCancelledStatus,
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
import { toast } from "@workspace/ui/components/toast";
import { cn } from "@workspace/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { StatusBadge } from "@/components/status-badge";
import { useCurrentUser } from "@/features/auth/hooks";
import { ApiError } from "@/lib/axios";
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
import { MissingSkuSection } from "./missing-sku-section";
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
	const [stagingGone, setStagingGone] = useState(false);
	const [skipConfirmOpen, setSkipConfirmOpen] = useState(false);
	const [skipRemainingCount, setSkipRemainingCount] = useState<number | null>(
		null,
	);
	const [actionError, setActionError] = useState<string | null>(null);
	const [elapsedNow, setElapsedNow] = useState(() => Date.now());
	const [announcedPhase, setAnnouncedPhase] = useState<string>("");
	const redirectedOnCompleteRef = useRef(false);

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

	// Redirect straight to Step 2 (Review Orders) once finalization completes
	useEffect(() => {
		if (
			!workspaceId ||
			!importDto ||
			importDto.status !== "COMPLETED" ||
			redirectedOnCompleteRef.current
		) {
			return;
		}
		redirectedOnCompleteRef.current = true;
		const details: string[] = [];
		if (importDto.createdProducts > 0) {
			details.push(
				`${importDto.createdProducts.toLocaleString()} new ${importDto.createdProducts === 1 ? "product" : "products"}`,
			);
		}
		if (importDto.createdVariants > 0) {
			details.push(
				`${importDto.createdVariants.toLocaleString()} new ${importDto.createdVariants === 1 ? "variant" : "variants"}`,
			);
		}
		const dupCount =
			importDto.duplicateInFileRows + importDto.duplicateExistingRows;
		if (dupCount > 0) {
			details.push(
				`${dupCount.toLocaleString()} ${dupCount === 1 ? "duplicate" : "duplicates"} skipped`,
			);
		}
		toast.add({
			title: `Imported ${importDto.importedRows.toLocaleString()} ${importDto.importedRows === 1 ? "order" : "orders"}`,
			description: details.length > 0 ? details.join(" • ") : undefined,
			type: "success",
		});
		router.replace(`/reports/${reportId}`);
	}, [workspaceId, importDto, reportId, router]);

	// Redirect to empty /reports/new when cancelled (unless switching to retry mode)
	useEffect(() => {
		if (importDto?.status === "CANCELLED" && !retryMode) {
			router.replace("/reports/new");
		}
	}, [importDto?.status, retryMode, router]);

	// Tick elapsed timer during UPLOADING and FINALIZING
	useEffect(() => {
		if (
			importDto?.status !== "UPLOADING" &&
			importDto?.status !== "FINALIZING"
		) {
			return;
		}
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
			if (
				err instanceof ApiError &&
				err.status === 409 &&
				importDto?.status === "FAILED"
			) {
				setStagingGone(true);
				setActionError(
					"Staged rows for this import are no longer available. Please upload your CSV file again.",
				);
				return;
			}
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
				(() => {
					const uploadPercent =
						uploadSession?.status === "done"
							? 100
							: (uploadSession?.percent ?? 0);
					const hasFirstServerUpdate = importDto.processedRows > 0;
					const serverPercent =
						hasFirstServerUpdate &&
						importDto.totalBytes &&
						importDto.totalBytes > 0
							? Math.min(
									99,
									Math.round(
										((importDto.processedBytes ?? 0) / importDto.totalBytes) *
											100,
									),
								)
							: null;

					return (
						<div className="flex flex-col gap-5">
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div className="flex flex-col gap-1">
									<h2 className="type-h2 text-foreground">Uploading CSV</h2>
									<p className="text-sm text-muted-foreground">
										Keep this tab open until your CSV file finishes sending and
										all rows are checked.
									</p>
								</div>
								<span className="rounded-lg border border-border bg-muted/30 px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
									Elapsed {formatElapsed(importDto.startedAt, elapsedNow)}
								</span>
							</div>

							<div className="flex flex-col gap-4">
								<div className="flex flex-col gap-1.5">
									<div className="flex items-center justify-between text-sm">
										<span className="font-medium text-foreground">
											Sending file
										</span>
										<span className="tabular-nums text-muted-foreground">
											{uploadPercent}%
										</span>
									</div>
									<Progress
										value={uploadPercent}
										aria-label="Sending CSV file"
									/>
								</div>

								<div className="flex flex-col gap-1.5">
									<div className="flex items-center justify-between text-sm">
										<span className="font-medium text-foreground">
											Checking rows
										</span>
										<span className="tabular-nums text-muted-foreground">
											{hasFirstServerUpdate && serverPercent !== null
												? `${serverPercent}%`
												: "Waiting for server..."}
										</span>
									</div>
									<Progress
										value={serverPercent ?? 0}
										indeterminate={
											!hasFirstServerUpdate || serverPercent === null
										}
										aria-label="Checking CSV rows"
									/>
									<p className="text-xs text-muted-foreground tabular-nums">
										Rows checked: {importDto.processedRows.toLocaleString()}
									</p>
								</div>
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
					);
				})()
			) : importDto && effectiveStatus === "NEEDS_SKUS" && workspaceId ? (
				<MissingSkuSection
					workspaceId={workspaceId}
					reportId={reportId}
					importId={importId}
					blankSkuRows={importDto.blankSkuRows}
					isCancelling={cancelMutation.isPending}
					isSkipping={skipMutation.isPending}
					onCancelImport={() => void handleCancel()}
					onRequestSkipRemaining={(remainingOrders) => {
						setSkipRemainingCount(remainingOrders);
						setSkipConfirmOpen(true);
					}}
					onCompletedToReady={() => {
						void refetch();
					}}
				/>
			) : importDto && effectiveStatus === "READY" ? (
				<div className="flex flex-col gap-6">
					<div className="flex flex-col gap-1">
						<h2 className="type-h2 text-foreground">Review upload summary</h2>
						<p className="text-sm text-muted-foreground">
							Verify row counts and order statuses before importing
						</p>
					</div>

					{importDto.failureCode || importDto.failureMessage ? (
						<Alert variant="warning">
							<AlertTitle>Previous import attempt paused</AlertTitle>
							<AlertDescription>
								{importDto.failureCode &&
								importDto.failureCode in REPORT_FAILURE_CODE_LABELS
									? REPORT_FAILURE_CODE_LABELS[importDto.failureCode]
									: importDto.failureMessage}
							</AlertDescription>
						</Alert>
					) : null}

					<div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-muted/15 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
						<div className="px-4 py-3">
							<p className="text-xs text-muted-foreground">Rows read</p>
							<p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
								{importDto.totalRows.toLocaleString()}
							</p>
						</div>
						<div className="px-4 py-3">
							<p className="text-xs text-muted-foreground">Ready to import</p>
							<p className="mt-1 text-lg font-semibold text-primary tabular-nums">
								{readyRows.toLocaleString()}
							</p>
						</div>
						<div className="px-4 py-3">
							<p className="text-xs text-muted-foreground">Invalid</p>
							<p
								className={cn(
									"mt-1 text-lg font-semibold tabular-nums",
									importDto.invalidRows > 0
										? "text-destructive"
										: "text-muted-foreground",
								)}
							>
								{importDto.invalidRows.toLocaleString()}
							</p>
						</div>
						<div className="px-4 py-3">
							<p className="text-xs text-muted-foreground">Skipped</p>
							<p
								className={cn(
									"mt-1 text-lg font-semibold tabular-nums",
									importDto.skippedRows > 0
										? "text-foreground"
										: "text-muted-foreground",
								)}
							>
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
						<div className="flex flex-col gap-3">
							<div className="flex flex-col gap-0.5">
								<h3 className="text-sm font-semibold text-foreground">
									Order statuses found
								</h3>
								<p className="text-xs text-muted-foreground">
									Cancelled and Canceled rows subtract from sales; all other
									statuses count normally
								</p>
							</div>

							<div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
								{statusEntries.map(([statusText, count], idx) => {
									const totalStatusRows = statusEntries.reduce(
										(sum, [, c]) => sum + c,
										0,
									);
									const pct =
										totalStatusRows > 0 ? (count / totalStatusRows) * 100 : 0;
									const cancelled = isCancelledStatus(statusText);
									const activeShade =
										idx === 0
											? "bg-primary"
											: idx === 1
												? "bg-foreground/45"
												: idx === 2
													? "bg-foreground/25"
													: "bg-foreground/15";
									return (
										<div
											key={statusText}
											style={{ width: `${pct}%` }}
											title={`${statusText}: ${count.toLocaleString()}`}
											className={cn(
												"h-full first:rounded-l-full last:rounded-r-full",
												cancelled ? "bg-destructive/75" : activeShade,
											)}
										/>
									);
								})}
							</div>

							<div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
								{statusEntries.map(([statusText, count]) => {
									const cancelled = isCancelledStatus(statusText);
									return (
										<div
											key={statusText}
											className="flex items-center justify-between gap-3 border-border px-3.5 py-2.5 sm:border-b sm:[&:nth-last-child(-n+2)]:border-b-0"
										>
											<StatusBadge
												status={statusText}
												label={statusText}
												tone={cancelled ? "destructive" : "neutral"}
											/>
											<span className="text-sm font-medium text-foreground tabular-nums">
												{count.toLocaleString()}
											</span>
										</div>
									);
								})}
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

					{importDto.phase === "WAITING_FOR_LOCK" ? (
						<p className="text-xs text-muted-foreground">
							Waiting for another import in this workspace to finish...
						</p>
					) : importDto.phase === "QUEUED" ? (
						<p className="text-xs text-muted-foreground">
							Queued — starting import worker...
						</p>
					) : null}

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
				<div className="flex flex-col items-center gap-3 py-10 text-center">
					<div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
						<IconCheck className="size-5" aria-hidden="true" />
					</div>
					<div className="flex flex-col gap-1">
						<h2 className="type-h2 text-foreground">
							{importDto.importedRows.toLocaleString()}{" "}
							{importDto.importedRows === 1 ? "order" : "orders"} imported
						</h2>
						<p className="text-sm text-muted-foreground">
							Redirecting to Review Orders...
						</p>
					</div>
					<Button
						nativeButton={false}
						variant="outline"
						size="sm"
						render={<Link href={`/reports/${reportId}`} />}
					>
						Continue to Review Orders
					</Button>
				</div>
			) : importDto && effectiveStatus === "FAILED" ? (
				(() => {
					const canRetryFinalize =
						!stagingGone &&
						importDto.status === "FAILED" &&
						importDto.totalRows > 0 &&
						importDto.failureCode !== "UPLOAD_ABORTED" &&
						importDto.failureCode !== "INGEST_FAILED";

					return (
						<div className="flex flex-col gap-5">
							<div className="flex flex-col gap-1">
								<h2 className="type-h2 text-foreground">Import failed</h2>
								<p className="text-sm text-muted-foreground">
									{canRetryFinalize
										? "You can retry importing the staged rows directly, or upload another CSV file."
										: "You can try uploading a file again for this same report, or return to the reports list."}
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
								<div className="flex flex-wrap items-center gap-2">
									{canRetryFinalize ? (
										<>
											<Button
												type="button"
												variant="outline"
												disabled={finalizeMutation.isPending}
												onClick={() => setRetryMode(true)}
											>
												Upload another file
											</Button>
											<Button
												type="button"
												disabled={finalizeMutation.isPending}
												onClick={() => void handleFinalize()}
											>
												{finalizeMutation.isPending
													? "Retrying import..."
													: "Retry import"}
											</Button>
										</>
									) : (
										<Button type="button" onClick={() => setRetryMode(true)}>
											Try again
										</Button>
									)}
								</div>
							</div>
						</div>
					);
				})()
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
								? `${(skipRemainingCount ?? importDto.blankSkuRows).toLocaleString()} orders with a missing SKU will be marked as skipped and will not be imported.`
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
		</ReportWizardShell>
	);
}

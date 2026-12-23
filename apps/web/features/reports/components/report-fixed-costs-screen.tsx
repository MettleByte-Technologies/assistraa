"use client";

import { RefreshIcon } from "@assistra/icons";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import type { SortingState } from "@tanstack/react-table";
import {
	type ReportOrderLineDto,
	type ReportOrderSortField,
	type ReportStatus,
	reportOrdersQuerySchema,
	type SalesChannel,
} from "@workspace/shared";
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
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@workspace/ui/components/empty";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { toast } from "@workspace/ui/components/toast";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type BadgeTone, StatusBadge } from "@/components/status-badge";
import { useCurrentUser } from "@/features/auth/hooks";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import {
	toDeleteOrderLineError,
	toReportApiError,
	toReportSummaryMutationError,
} from "../errors";
import {
	formatReportDateRange,
	formatReportMetricCell,
	type ReportMetricKey,
} from "../format";
import {
	reportKeys,
	useCompleteReportMutation,
	useDeleteReportOrderLineMutation,
	useReportOrdersQuery,
	useReportOrdersSummaryQuery,
	useReportQuery,
	useReportSummaryQuery,
} from "../hooks";
import { REPORT_CHANNEL_LABELS, REPORT_STATUS_LABELS } from "../labels";
import { getReportEntryHref } from "../navigation";
import { ReportKpiPanel } from "./report-kpi-panel";
import {
	ReportOrdersFilterPopover,
	type ReportOrdersFilterValues,
} from "./report-orders-filter-popover";
import { ReportOrdersTable } from "./report-orders-table";
import { ReportSummaryModal } from "./report-summary-modal";
import { ReportWizardShell } from "./report-wizard-shell";

const CHANNEL_TONES: Record<SalesChannel, BadgeTone> = {
	AMAZON: "warning",
	SHOPIFY: "success",
	WALMART: "info",
};

const REPORT_STATUS_TONES: Record<ReportStatus, BadgeTone> = {
	DRAFT: "neutral",
	DONE: "success",
};

const KPI_CARDS: ReadonlyArray<{ label: string; key: ReportMetricKey }> = [
	{ label: "Total Sales", key: "totalSales" },
	{ label: "Reimbursements", key: "reimbursements" },
	{ label: "Total Income", key: "totalIncome" },
	{ label: "Total Cost", key: "totalCost" },
	{ label: "Fixed Expenses", key: "fixedExpenses" },
	{ label: "Operating Expense", key: "operatingExpense" },
	{ label: "Net Profit", key: "netProfit" },
	{ label: "Net Profit %", key: "netProfitPercent" },
];

const DEFAULT_PAGE_SIZE = 25;

interface ReportFixedCostsScreenProps {
	reportId: string;
}

export function ReportFixedCostsScreen({
	reportId,
}: ReportFixedCostsScreenProps) {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	const { data: user, isLoading: isUserLoading } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const {
		data: report,
		isLoading: isReportLoading,
		isError: isReportError,
		error: reportError,
		refetch: refetchReport,
	} = useReportQuery(workspaceId, reportId);

	useEffect(() => {
		if (!report) return;
		if (
			report.status === "DONE" ||
			!report.latestImport ||
			report.latestImport.status !== "COMPLETED"
		) {
			router.replace(getReportEntryHref(report));
		}
	}, [report, router]);

	const isReadyForStep4 =
		Boolean(report) &&
		report?.latestImport?.status === "COMPLETED" &&
		report?.status === "DRAFT";

	const parsedQuery = useMemo(() => {
		const statusParams = searchParams.getAll("status");
		const raw = {
			page: searchParams.get("page") ?? undefined,
			pageSize: searchParams.get("pageSize") ?? String(DEFAULT_PAGE_SIZE),
			search: searchParams.get("search") ?? undefined,
			status: statusParams.length > 0 ? statusParams : undefined,
			orderDateFrom: searchParams.get("orderDateFrom") ?? undefined,
			orderDateTo: searchParams.get("orderDateTo") ?? undefined,
			sortBy: searchParams.get("sortBy") ?? undefined,
			sortDir: searchParams.get("sortDir") ?? undefined,
		};
		const result = reportOrdersQuerySchema.safeParse(raw);
		return result.success
			? result.data
			: reportOrdersQuerySchema.parse({ pageSize: DEFAULT_PAGE_SIZE });
	}, [searchParams]);

	const updateQueryParams = useCallback(
		(mutate: (params: URLSearchParams) => void) => {
			const params = new URLSearchParams(searchParams.toString());
			mutate(params);
			const qs = params.toString();
			const target = pathname.startsWith(`/reports/${reportId}/fixed-costs`)
				? `/reports/${reportId}/fixed-costs`
				: pathname;
			router.replace(qs ? `${target}?${qs}` : target, { scroll: false });
		},
		[pathname, reportId, router, searchParams],
	);

	const [search, setSearch] = useState(parsedQuery.search ?? "");
	const debouncedSearch = useDebouncedValue(search.trim(), 300);

	useEffect(() => {
		setSearch(parsedQuery.search ?? "");
	}, [parsedQuery.search]);

	useEffect(() => {
		const urlSearch = parsedQuery.search ?? "";
		if (debouncedSearch === urlSearch) return;
		updateQueryParams((params) => {
			if (debouncedSearch) {
				params.set("search", debouncedSearch);
			} else {
				params.delete("search");
			}
			params.delete("page");
		});
	}, [debouncedSearch, parsedQuery.search, updateQueryParams]);

	const effectiveQuery = useMemo(
		() => ({
			...parsedQuery,
			search: debouncedSearch || undefined,
		}),
		[debouncedSearch, parsedQuery],
	);

	const {
		data: reportSummary,
		isLoading: isSummaryLoading,
		isError: isSummaryError,
		refetch: refetchSummary,
	} = useReportSummaryQuery(workspaceId, reportId, {
		enabled: isReadyForStep4,
	});

	const { data: ordersSummary } = useReportOrdersSummaryQuery(
		workspaceId,
		reportId,
		{ enabled: isReadyForStep4 },
	);

	const {
		data: ordersPage,
		isLoading: isOrdersLoading,
		isFetching: isOrdersFetching,
		isError: isOrdersError,
		error: ordersError,
		refetch: refetchOrders,
	} = useReportOrdersQuery(workspaceId, reportId, effectiveQuery, {
		enabled: isReadyForStep4,
	});

	const queryClient = useQueryClient();
	const activeMutationCount = useIsMutating({
		mutationKey: reportKeys.detail(workspaceId ?? "", reportId),
	});
	const deleteLineMutation = useDeleteReportOrderLineMutation(
		workspaceId ?? "",
		reportId,
	);
	const completeReportMutation = useCompleteReportMutation(
		workspaceId ?? "",
		reportId,
	);
	const [deletingLine, setDeletingLine] = useState<ReportOrderLineDto | null>(
		null,
	);
	const [summaryModalOpen, setSummaryModalOpen] = useState(false);
	const [summaryInputFailed, setSummaryInputFailed] = useState(false);
	const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
	const [liveAnnouncement, setLiveAnnouncement] = useState("");

	const sorting: SortingState = useMemo(
		() => [
			{
				id: parsedQuery.sortBy,
				desc: parsedQuery.sortDir === "desc",
			},
		],
		[parsedQuery.sortBy, parsedQuery.sortDir],
	);

	const handleSearchChange = useCallback((nextSearch: string) => {
		setSearch(nextSearch);
	}, []);

	const handleApplyFilters = useCallback(
		(next: ReportOrdersFilterValues) => {
			updateQueryParams((params) => {
				params.delete("page");
				params.delete("status");
				params.delete("orderDateFrom");
				params.delete("orderDateTo");
				if (next.status && next.status.length > 0) {
					for (const s of next.status) {
						params.append("status", s);
					}
				}
				if (next.orderDateFrom && next.orderDateTo) {
					params.set("orderDateFrom", next.orderDateFrom);
					params.set("orderDateTo", next.orderDateTo);
				}
			});
		},
		[updateQueryParams],
	);

	const handleSortingChange = useCallback(
		(nextSorting: SortingState) => {
			const primary = nextSorting[0];
			updateQueryParams((params) => {
				if (!primary) {
					params.delete("sortBy");
					params.delete("sortDir");
				} else {
					params.set("sortBy", primary.id as ReportOrderSortField);
					params.set("sortDir", primary.desc ? "desc" : "asc");
				}
				params.delete("page");
			});
		},
		[updateQueryParams],
	);

	const handleClearFilters = useCallback(() => {
		setSearch("");
		updateQueryParams((params) => {
			params.delete("page");
			params.delete("search");
			params.delete("status");
			params.delete("orderDateFrom");
			params.delete("orderDateTo");
		});
	}, [updateQueryParams]);

	const handlePageChange = useCallback(
		(nextPage: number) => {
			updateQueryParams((params) => {
				if (nextPage <= 1) params.delete("page");
				else params.set("page", String(nextPage));
			});
		},
		[updateQueryParams],
	);

	const handlePageSizeChange = useCallback(
		(nextPageSize: number) => {
			updateQueryParams((params) => {
				params.delete("page");
				if (nextPageSize === DEFAULT_PAGE_SIZE) params.delete("pageSize");
				else params.set("pageSize", String(nextPageSize));
			});
		},
		[updateQueryParams],
	);

	const handleConfirmDeleteLine = async () => {
		if (!deletingLine || !report) return;
		try {
			await deleteLineMutation.mutateAsync(deletingLine.id);
			toast.add({
				title: "Order line deleted",
				description: `Order ${deletingLine.orderId} removed from this report.`,
				type: "success",
			});
			setLiveAnnouncement("Order line deleted");
			setDeletingLine(null);
		} catch (err) {
			const msg = toDeleteOrderLineError(err, {
				isDone: report.status === "DONE",
			});
			toast.add({
				title: msg,
				type: "error",
			});
			setLiveAnnouncement("Error deleting order line");
		}
	};

	const hasNoOrderLines =
		ordersSummary !== undefined && ordersSummary.totalLines === 0;
	const isAnyMutationPending =
		activeMutationCount > 0 || completeReportMutation.isPending;

	const handleConfirmSaveReport = async () => {
		if (!report || !workspaceId || isAnyMutationPending || summaryInputFailed) {
			return;
		}
		try {
			await completeReportMutation.mutateAsync();
			toast.add({
				title: "Report saved",
				description: "This report is now marked as Done.",
				type: "success",
			});
			setLiveAnnouncement("Report saved");
			setSaveConfirmOpen(false);
			router.push("/reports");
		} catch (err) {
			const mapped = toReportApiError(err);
			if (mapped.kind === "conflict") {
				void queryClient.invalidateQueries({
					queryKey: reportKeys.summary(workspaceId, reportId),
				});
				void queryClient.invalidateQueries({
					queryKey: reportKeys.orders(workspaceId, reportId),
				});
				void queryClient.invalidateQueries({
					queryKey: reportKeys.detail(workspaceId, reportId),
				});
			}
			const msg = toReportSummaryMutationError(err, {
				action: "complete",
				hasNoLines: hasNoOrderLines,
				isDone: report.status === "DONE",
			});
			toast.add({ title: msg, type: "error" });
			setLiveAnnouncement("Error saving report");
			setSaveConfirmOpen(false);
		}
	};

	const mappedReportError = isReportError
		? toReportApiError(reportError)
		: null;
	const showInitialLoading =
		isUserLoading || (Boolean(workspaceId) && isReportLoading);

	if (mappedReportError?.kind === "not_found") {
		return (
			<ReportWizardShell
				pageTitle="Fixed Costs"
				currentStepIndex={3}
				reportId={reportId}
				maxWidthClassName="max-w-7xl"
				cardClassName="max-w-7xl"
				footer={
					!showInitialLoading && isReadyForStep4 && report ? (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}/costs`} />}
							>
								Back
							</Button>
							{hasNoOrderLines ? (
								<Tooltip>
									<TooltipTrigger
										render={
											<Button
												type="button"
												aria-disabled="true"
												className="cursor-not-allowed opacity-50"
												onClick={(e) => e.preventDefault()}
											>
												Save report
											</Button>
										}
									/>
									<TooltipContent>
										Add or import at least one order line before saving.
									</TooltipContent>
								</Tooltip>
							) : (
								<Button
									type="button"
									disabled={isAnyMutationPending}
									onClick={() => setSaveConfirmOpen(true)}
								>
									{isAnyMutationPending ? "Saving..." : "Save report"}
								</Button>
							)}
						</>
					) : (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}/costs`} />}
							>
								Back
							</Button>
							<Button type="button" disabled>
								Save report
							</Button>
						</>
					)
				}
			>
				<Empty className="py-12">
					<EmptyHeader>
						<EmptyTitle>Report not found</EmptyTitle>
						<EmptyDescription>
							This report does not exist or you do not have access to it.
						</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Button nativeButton={false} render={<Link href="/reports" />}>
							Back to reports
						</Button>
					</EmptyContent>
				</Empty>
			</ReportWizardShell>
		);
	}

	if (isReportError) {
		return (
			<ReportWizardShell
				pageTitle="Fixed Costs"
				currentStepIndex={3}
				reportId={reportId}
				maxWidthClassName="max-w-7xl"
				cardClassName="max-w-7xl"
				footer={
					!showInitialLoading && isReadyForStep4 && report ? (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}/costs`} />}
							>
								Back
							</Button>
							{hasNoOrderLines ? (
								<Tooltip>
									<TooltipTrigger
										render={
											<Button
												type="button"
												aria-disabled="true"
												className="cursor-not-allowed opacity-50"
												onClick={(e) => e.preventDefault()}
											>
												Save report
											</Button>
										}
									/>
									<TooltipContent>
										Add or import at least one order line before saving.
									</TooltipContent>
								</Tooltip>
							) : (
								<Button
									type="button"
									disabled={isAnyMutationPending}
									onClick={() => setSaveConfirmOpen(true)}
								>
									{isAnyMutationPending ? "Saving..." : "Save report"}
								</Button>
							)}
						</>
					) : (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}/costs`} />}
							>
								Back
							</Button>
							<Button type="button" disabled>
								Save report
							</Button>
						</>
					)
				}
			>
				<Empty className="py-12">
					<EmptyHeader>
						<EmptyTitle>Unable to load report</EmptyTitle>
						<EmptyDescription>
							{mappedReportError?.userMessage ??
								"Something went wrong. Please try again."}
						</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Button
							type="button"
							variant="outline"
							onClick={() => void refetchReport()}
						>
							<RefreshIcon className="size-4" />
							Retry
						</Button>
					</EmptyContent>
				</Empty>
			</ReportWizardShell>
		);
	}

	const hasActiveFilters = Boolean(
		debouncedSearch.length > 0 ||
			(parsedQuery.status && parsedQuery.status.length > 0) ||
			(parsedQuery.orderDateFrom && parsedQuery.orderDateTo),
	);

	return (
		<TooltipProvider>
			<div className="sr-only" aria-live="polite" aria-atomic="true">
				{liveAnnouncement}
			</div>

			<ReportWizardShell
				pageTitle="Fixed Costs"
				currentStepIndex={3}
				reportId={reportId}
				maxWidthClassName="max-w-7xl"
				cardClassName="max-w-7xl"
				footer={
					!showInitialLoading && isReadyForStep4 && report ? (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}/costs`} />}
							>
								Back
							</Button>
							{hasNoOrderLines ? (
								<Tooltip>
									<TooltipTrigger
										render={
											<Button
												type="button"
												aria-disabled="true"
												className="cursor-not-allowed opacity-50"
												onClick={(e) => e.preventDefault()}
											>
												Save report
											</Button>
										}
									/>
									<TooltipContent>
										Add or import at least one order line before saving.
									</TooltipContent>
								</Tooltip>
							) : (
								<Button
									type="button"
									disabled={isAnyMutationPending}
									onClick={() => setSaveConfirmOpen(true)}
								>
									{isAnyMutationPending ? "Saving..." : "Save report"}
								</Button>
							)}
						</>
					) : (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}/costs`} />}
							>
								Back
							</Button>
							<Button type="button" disabled>
								Save report
							</Button>
						</>
					)
				}
			>
				{showInitialLoading || !isReadyForStep4 ? (
					<div className="flex flex-col gap-6">
						<div className="flex flex-col gap-2">
							<Skeleton className="h-7 w-64" />
							<Skeleton className="h-4 w-48" />
						</div>
						<Skeleton className="h-72 w-full rounded-xl" />
						<Skeleton className="h-36 w-full rounded-xl" />
					</div>
				) : report ? (
					<div className="flex flex-col gap-6">
						<div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
							<div className="flex flex-col gap-1.5">
								<div className="flex flex-wrap items-center gap-2.5">
									<h2 className="type-h2 text-foreground">{report.name}</h2>
									<StatusBadge
										status={report.salesChannel}
										label={REPORT_CHANNEL_LABELS[report.salesChannel]}
										tone={CHANNEL_TONES[report.salesChannel]}
									/>
									<StatusBadge
										status={report.status}
										label={REPORT_STATUS_LABELS[report.status]}
										tone={REPORT_STATUS_TONES[report.status]}
									/>
								</div>
								<p className="text-sm text-muted-foreground tabular-nums">
									{formatReportDateRange(report.dateFrom, report.dateTo)}
								</p>
							</div>
							<Button
								type="button"
								variant="outline"
								onClick={() => setSummaryModalOpen(true)}
							>
								Add Fixed Costs
							</Button>
						</div>

						{isOrdersError ? (
							<Empty className="py-12">
								<EmptyHeader>
									<EmptyTitle>Unable to load order lines</EmptyTitle>
									<EmptyDescription>
										{toReportApiError(ordersError).userMessage}
									</EmptyDescription>
								</EmptyHeader>
								<EmptyContent>
									<Button
										type="button"
										variant="outline"
										onClick={() => void refetchOrders()}
									>
										<RefreshIcon className="size-4" />
										Retry
									</Button>
								</EmptyContent>
							</Empty>
						) : (
							<ReportOrdersTable
								items={ordersPage?.items ?? []}
								total={ordersPage?.total ?? 0}
								page={parsedQuery.page}
								pageSize={parsedQuery.pageSize}
								search={search}
								sorting={sorting}
								canDelete={report.status === "DRAFT"}
								isLoading={isOrdersLoading}
								isRefetching={isOrdersFetching && !isOrdersLoading}
								emptySlot={
									<Empty className="py-12">
										<EmptyHeader>
											<EmptyTitle>
												{hasActiveFilters
													? "No matching order lines"
													: "No order lines in this report"}
											</EmptyTitle>
											<EmptyDescription>
												{hasActiveFilters
													? "Try clearing your search or filters to see all order lines."
													: "All order lines have been removed from this report."}
											</EmptyDescription>
										</EmptyHeader>
										{hasActiveFilters ? (
											<EmptyContent>
												<Button
													type="button"
													variant="outline"
													onClick={handleClearFilters}
												>
													Clear filters
												</Button>
											</EmptyContent>
										) : null}
									</Empty>
								}
								toolbarRight={
									<ReportOrdersFilterPopover
										statusBreakdown={ordersSummary?.statusBreakdown ?? []}
										applied={{
											status: parsedQuery.status,
											orderDateFrom: parsedQuery.orderDateFrom,
											orderDateTo: parsedQuery.orderDateTo,
										}}
										onApply={handleApplyFilters}
										onClear={() =>
											handleApplyFilters({
												status: undefined,
												orderDateFrom: undefined,
												orderDateTo: undefined,
											})
										}
									/>
								}
								onSearchChange={handleSearchChange}
								onSortingChange={handleSortingChange}
								onPageChange={handlePageChange}
								onPageSizeChange={handlePageSizeChange}
								onDeleteLine={setDeletingLine}
							/>
						)}

						{isSummaryLoading ? (
							<Skeleton className="h-36 w-full rounded-xl" />
						) : isSummaryError ? (
							<div className="flex items-center justify-between rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm">
								<span className="text-muted-foreground">
									Unable to load report summary KPIs.
								</span>
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => void refetchSummary()}
								>
									Retry
								</Button>
							</div>
						) : (
							<ReportKpiPanel
								columns={4}
								items={KPI_CARDS.map((card) => {
									const formatted = formatReportMetricCell(
										reportSummary?.totals ?? null,
										card.key,
									);
									return {
										key: card.key,
										label: card.label,
										value: formatted.text,
										tone: formatted.isNegative ? "destructive" : "default",
									};
								})}
							/>
						)}
					</div>
				) : null}

				<AlertDialog
					open={Boolean(deletingLine)}
					onOpenChange={(open) => {
						if (!open && !deleteLineMutation.isPending) {
							setDeletingLine(null);
						}
					}}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>Delete this order line?</AlertDialogTitle>
							<AlertDialogDescription>
								Delete this order line? The order can be imported again in
								another report. This cannot be undone.
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel disabled={deleteLineMutation.isPending}>
								Cancel
							</AlertDialogCancel>
							<AlertDialogAction
								disabled={deleteLineMutation.isPending}
								className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
								onClick={() => void handleConfirmDeleteLine()}
							>
								{deleteLineMutation.isPending ? "Deleting..." : "Delete"}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>

				{report && workspaceId ? (
					<ReportSummaryModal
						open={summaryModalOpen}
						onOpenChange={setSummaryModalOpen}
						mode="edit"
						workspaceId={workspaceId}
						report={report}
						onFailedInputChange={setSummaryInputFailed}
					/>
				) : null}

				<AlertDialog
					open={saveConfirmOpen}
					onOpenChange={(open) => {
						if (!open && !completeReportMutation.isPending) {
							setSaveConfirmOpen(false);
						}
					}}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>Save report?</AlertDialogTitle>
							<AlertDialogDescription>
								A saved report cannot be edited, only viewed or deleted.
								{summaryInputFailed ? (
									<span className="mt-2 block text-destructive">
										A summary input failed to save. Please open Add Fixed Costs
										and fix or revert it before saving.
									</span>
								) : null}
								{(ordersSummary?.missingCostVariants ?? 0) > 0 ? (
									<span className="mt-2 block text-amber-600 dark:text-amber-400">
										Note: {ordersSummary?.missingCostVariants}{" "}
										{ordersSummary?.missingCostVariants === 1
											? "variant has missing COGS (counts as $0.00)."
											: "variants have missing COGS (their cost counts as $0.00)."}
									</span>
								) : null}
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel disabled={completeReportMutation.isPending}>
								Cancel
							</AlertDialogCancel>
							<AlertDialogAction
								disabled={isAnyMutationPending || summaryInputFailed}
								onClick={() => void handleConfirmSaveReport()}
							>
								{completeReportMutation.isPending ? "Saving..." : "Save report"}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			</ReportWizardShell>
		</TooltipProvider>
	);
}

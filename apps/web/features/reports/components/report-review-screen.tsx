"use client";

import { RefreshIcon } from "@assistra/icons";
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
import { cn } from "@workspace/ui/lib/utils";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type BadgeTone, StatusBadge } from "@/components/status-badge";
import { useCurrentUser } from "@/features/auth/hooks";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { toDeleteOrderLineError, toReportApiError } from "../errors";
import { formatReportDateRange, formatSignedCents } from "../format";
import {
	useDeleteReportOrderLineMutation,
	useReportOrdersQuery,
	useReportOrdersSummaryQuery,
	useReportQuery,
} from "../hooks";
import { REPORT_CHANNEL_LABELS, REPORT_STATUS_LABELS } from "../labels";
import {
	ReportOrdersFilterPopover,
	type ReportOrdersFilterValues,
} from "./report-orders-filter-popover";
import { ReportOrdersTable } from "./report-orders-table";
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

const DEFAULT_PAGE_SIZE = 25;

interface ReportReviewScreenProps {
	reportId: string;
}

export function ReportReviewScreen({ reportId }: ReportReviewScreenProps) {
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

	// Redirect when report has no completed import
	useEffect(() => {
		if (!report) return;
		if (!report.latestImport) {
			router.replace("/reports/new");
			return;
		}
		if (report.latestImport.status !== "COMPLETED") {
			router.replace(`/reports/${reportId}/import/${report.latestImport.id}`);
		}
	}, [report, reportId, router]);

	const isReadyForReview =
		Boolean(report) && report?.latestImport?.status === "COMPLETED";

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
			const target = pathname.startsWith(`/reports/${reportId}`)
				? `/reports/${reportId}`
				: pathname;
			router.replace(qs ? `${target}?${qs}` : target, { scroll: false });
		},
		[pathname, reportId, router, searchParams],
	);

	const [search, setSearch] = useState(parsedQuery.search ?? "");
	const debouncedSearch = useDebouncedValue(search.trim(), 250);

	const {
		data: ordersData,
		isLoading: isOrdersLoading,
		isFetching: isOrdersFetching,
		isError: isOrdersError,
		error: ordersError,
		refetch: refetchOrders,
	} = useReportOrdersQuery(
		workspaceId,
		reportId,
		{
			...parsedQuery,
			search: debouncedSearch || undefined,
		},
		{ enabled: isReadyForReview },
	);

	const {
		data: summary,
		isLoading: isSummaryLoading,
		isError: isSummaryError,
		refetch: refetchSummary,
	} = useReportOrdersSummaryQuery(workspaceId, reportId, {
		enabled: isReadyForReview,
	});

	const deleteLineMutation = useDeleteReportOrderLineMutation(
		workspaceId ?? "",
		reportId,
	);
	const [deletingLine, setDeletingLine] = useState<ReportOrderLineDto | null>(
		null,
	);

	const sorting: SortingState = useMemo(() => {
		return [{ id: parsedQuery.sortBy, desc: parsedQuery.sortDir === "desc" }];
	}, [parsedQuery.sortBy, parsedQuery.sortDir]);

	const handleSearchChange = useCallback(
		(nextSearch: string) => {
			setSearch(nextSearch);
			updateQueryParams((params) => {
				params.delete("page");
				const trimmed = nextSearch.trim();
				if (trimmed) params.set("search", trimmed);
				else params.delete("search");
			});
		},
		[updateQueryParams],
	);

	const handleSortingChange = useCallback(
		(nextSorting: SortingState) => {
			const first = nextSorting[0];
			updateQueryParams((params) => {
				params.delete("page");
				if (first) {
					params.set("sortBy", first.id as ReportOrderSortField);
					params.set("sortDir", first.desc ? "desc" : "asc");
				} else {
					params.delete("sortBy");
					params.delete("sortDir");
				}
			});
		},
		[updateQueryParams],
	);

	const handleApplyFilters = useCallback(
		(next: ReportOrdersFilterValues) => {
			updateQueryParams((params) => {
				params.delete("page");
				params.delete("status");
				if (next.status && next.status.length > 0) {
					for (const s of next.status) {
						params.append("status", s);
					}
				}
				if (next.orderDateFrom && next.orderDateTo) {
					params.set("orderDateFrom", next.orderDateFrom);
					params.set("orderDateTo", next.orderDateTo);
				} else {
					params.delete("orderDateFrom");
					params.delete("orderDateTo");
				}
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
			setDeletingLine(null);
		} catch (err) {
			toast.add({
				title: toDeleteOrderLineError(err, {
					isDone: report.status === "DONE",
				}),
				type: "error",
			});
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
				pageTitle="Review Orders"
				currentStepIndex={1}
				maxWidthClassName="max-w-7xl"
				cardClassName="max-w-7xl"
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
				pageTitle="Review Orders"
				currentStepIndex={1}
				maxWidthClassName="max-w-7xl"
				cardClassName="max-w-7xl"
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

	const totalSalesFormatted = formatSignedCents(summary?.totalSales ?? 0);
	const cancelledSalesFormatted = formatSignedCents(
		summary?.cancelledSales ?? 0,
	);
	const totalUnits = summary?.totalUnits ?? 0;

	return (
		<TooltipProvider>
			<ReportWizardShell
				pageTitle="Review Orders"
				currentStepIndex={1}
				maxWidthClassName="max-w-7xl"
				cardClassName="max-w-7xl"
			>
				{showInitialLoading || !isReadyForReview ? (
					<div className="flex flex-col gap-6">
						<div className="flex flex-col gap-2">
							<Skeleton className="h-7 w-64" />
							<Skeleton className="h-4 w-48" />
						</div>
						<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
							{["k1", "k2", "k3", "k4"].map((k) => (
								<Skeleton key={k} className="h-20 w-full rounded-xl" />
							))}
						</div>
						<Skeleton className="h-72 w-full rounded-xl" />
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
						</div>

						{isSummaryLoading ? (
							<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
								{["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"].map((k) => (
									<Skeleton key={k} className="h-20 w-full rounded-xl" />
								))}
							</div>
						) : isSummaryError ? (
							<div className="flex items-center justify-between rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm">
								<span className="text-muted-foreground">
									Unable to load summary KPIs.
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
							<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
								<div className="rounded-xl border border-border bg-muted/20 p-3.5">
									<p className="text-xs text-muted-foreground">Total orders</p>
									<p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
										{(summary?.totalOrders ?? 0).toLocaleString()}
									</p>
								</div>
								<div className="rounded-xl border border-border bg-muted/20 p-3.5">
									<p className="text-xs text-muted-foreground">Total lines</p>
									<p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
										{(summary?.totalLines ?? 0).toLocaleString()}
									</p>
								</div>
								<div className="rounded-xl border border-border bg-muted/20 p-3.5">
									<p className="text-xs text-muted-foreground">Total units</p>
									<p
										className={cn(
											"mt-1 text-lg font-semibold tabular-nums",
											totalUnits < 0 ? "text-destructive" : "text-foreground",
										)}
									>
										{totalUnits.toLocaleString()}
									</p>
								</div>
								<div className="rounded-xl border border-border bg-muted/20 p-3.5">
									<p className="text-xs text-muted-foreground">Total sales</p>
									<p
										className={cn(
											"mt-1 text-lg font-semibold tabular-nums",
											totalSalesFormatted.isNegative
												? "text-destructive"
												: "text-foreground",
										)}
									>
										{totalSalesFormatted.text}
									</p>
								</div>
								<div className="rounded-xl border border-border bg-muted/20 p-3.5">
									<p className="text-xs text-muted-foreground">
										Cancelled lines
									</p>
									<p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
										{(summary?.cancelledLines ?? 0).toLocaleString()}
									</p>
								</div>
								<div className="rounded-xl border border-border bg-muted/20 p-3.5">
									<p className="text-xs text-muted-foreground">
										Cancelled sales
									</p>
									<p
										className={cn(
											"mt-1 text-lg font-semibold tabular-nums",
											cancelledSalesFormatted.isNegative
												? "text-destructive"
												: "text-foreground",
										)}
									>
										{cancelledSalesFormatted.text}
									</p>
								</div>
								<div className="rounded-xl border border-border bg-muted/20 p-3.5">
									<p className="text-xs text-muted-foreground">Unique SKUs</p>
									<p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
										{(summary?.uniqueSkus ?? 0).toLocaleString()}
									</p>
								</div>
								<div className="rounded-xl border border-border bg-muted/20 p-3.5">
									<p className="text-xs text-muted-foreground">Missing costs</p>
									<p
										className={cn(
											"mt-1 text-lg font-semibold tabular-nums",
											(summary?.missingCostVariants ?? 0) > 0
												? "text-amber-600 dark:text-amber-400"
												: "text-foreground",
										)}
									>
										{(summary?.missingCostVariants ?? 0).toLocaleString()}
									</p>
								</div>
							</div>
						)}

						{isOrdersError ? (
							<div className="rounded-2xl border border-border bg-card">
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
							</div>
						) : !isOrdersLoading &&
							(ordersData?.total ?? 0) === 0 &&
							!hasActiveFilters ? (
							<div className="rounded-2xl border border-border bg-card">
								<Empty className="py-12">
									<EmptyHeader>
										<EmptyTitle>No order lines in this report</EmptyTitle>
										<EmptyDescription>
											This report currently has zero order lines.
										</EmptyDescription>
									</EmptyHeader>
								</Empty>
							</div>
						) : (
							<ReportOrdersTable
								items={ordersData?.items ?? []}
								total={ordersData?.total ?? 0}
								page={parsedQuery.page}
								pageSize={parsedQuery.pageSize}
								search={search}
								sorting={sorting}
								canDelete={report.status === "DRAFT"}
								isLoading={isOrdersLoading}
								isRefetching={isOrdersFetching && !isOrdersLoading}
								emptySlot={
									hasActiveFilters ? (
										<div className="flex flex-col items-center gap-3 py-4">
											<p className="text-sm font-medium text-foreground">
												No order lines match these filters
											</p>
											<Button
												type="button"
												variant="outline"
												size="sm"
												onClick={handleClearFilters}
											>
												Clear filters
											</Button>
										</div>
									) : undefined
								}
								toolbarRight={
									<ReportOrdersFilterPopover
										statusBreakdown={summary?.statusBreakdown ?? []}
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

						<div className="flex items-center justify-between border-t border-border pt-4">
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href="/reports" />}
							>
								Back to reports
							</Button>
							<Tooltip>
								<TooltipTrigger
									render={
										<Button
											type="button"
											aria-disabled="true"
											className="cursor-not-allowed opacity-50"
											onClick={(e) => e.preventDefault()}
										>
											Next
										</Button>
									}
								/>
								<TooltipContent>Coming soon</TooltipContent>
							</Tooltip>
						</div>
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
			</ReportWizardShell>
		</TooltipProvider>
	);
}

"use client";

import { RefreshIcon } from "@assistra/icons";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import type { SortingState } from "@tanstack/react-table";
import {
	type ReportCostSortField,
	type ReportStatus,
	reportCostsQuerySchema,
	type SalesChannel,
} from "@workspace/shared";
import { Alert, AlertDescription } from "@workspace/ui/components/alert";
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
import { Label } from "@workspace/ui/components/label";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { Switch } from "@workspace/ui/components/switch";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { type BadgeTone, StatusBadge } from "@/components/status-badge";
import { useCurrentUser } from "@/features/auth/hooks";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { createCostQueueStore } from "../cost-queue-store";
import { toReportApiError } from "../errors";
import { formatReportDateRange, formatSignedCents } from "../format";
import {
	reportKeys,
	usePatchReportCostMutation,
	useReportCostsQuery,
	useReportCostsSummaryQuery,
	useReportQuery,
} from "../hooks";
import { REPORT_CHANNEL_LABELS, REPORT_STATUS_LABELS } from "../labels";
import { getReportEntryHref } from "../navigation";
import { ReportCostsTable } from "./report-costs-table";
import { ReportKpiPanel } from "./report-kpi-panel";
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

interface ReportCostsScreenProps {
	reportId: string;
}

export function ReportCostsScreen({ reportId }: ReportCostsScreenProps) {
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
		if (report.latestImport?.status !== "COMPLETED") {
			router.replace(
				getReportEntryHref({
					id: reportId,
					status: "DRAFT",
					latestImport: report.latestImport,
				}),
			);
		}
	}, [report, reportId, router]);

	const isReadyForCosts =
		Boolean(report) && report?.latestImport?.status === "COMPLETED";
	const isDone = report?.status === "DONE";

	const parsedQuery = useMemo(() => {
		const raw = {
			page: searchParams.get("page") ?? undefined,
			pageSize: searchParams.get("pageSize") ?? String(DEFAULT_PAGE_SIZE),
			search: searchParams.get("search") ?? undefined,
			missingOnly: searchParams.get("missingOnly") ?? undefined,
			sortBy: searchParams.get("sortBy") ?? undefined,
			sortDir: searchParams.get("sortDir") ?? undefined,
		};
		const result = reportCostsQuerySchema.safeParse(raw);
		return result.success
			? result.data
			: reportCostsQuerySchema.parse({ pageSize: DEFAULT_PAGE_SIZE });
	}, [searchParams]);

	const updateQueryParams = useCallback(
		(mutate: (params: URLSearchParams) => void) => {
			const params = new URLSearchParams(searchParams.toString());
			mutate(params);
			const qs = params.toString();
			const target = pathname.startsWith(`/reports/${reportId}/costs`)
				? `/reports/${reportId}/costs`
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
		data: summary,
		isLoading: isSummaryLoading,
		isError: isSummaryError,
		refetch: refetchSummary,
	} = useReportCostsSummaryQuery(workspaceId, reportId, {
		enabled: isReadyForCosts,
	});

	const {
		data: costsPage,
		isLoading: isCostsLoading,
		isFetching: isCostsFetching,
		isError: isCostsError,
		error: costsError,
		refetch: refetchCosts,
	} = useReportCostsQuery(workspaceId, reportId, effectiveQuery, {
		enabled: isReadyForCosts,
	});

	const queryClient = useQueryClient();
	const activeCostMutations = useIsMutating({
		mutationKey: reportKeys.detail(workspaceId ?? "", reportId),
	});
	const patchCostMutation = usePatchReportCostMutation(
		workspaceId ?? "",
		reportId,
	);
	const mutateAsyncRef = useRef(patchCostMutation.mutateAsync);
	mutateAsyncRef.current = patchCostMutation.mutateAsync;
	const hadCostActivityRef = useRef(false);

	// External store keeps per-row state & save queues across paging/sorting/filtering
	// without re-rendering the screen or table on every keystroke.
	const [store] = useState(() =>
		createCostQueueStore({
			isDone: false,
			onPatchCost: (variantId, input) =>
				mutateAsyncRef.current({ variantId, input }),
		}),
	);

	useEffect(() => {
		store.updateConfig({
			isDone,
			onPatchCost: (variantId, input) =>
				mutateAsyncRef.current({ variantId, input }),
		});
	}, [isDone, store]);

	useEffect(() => {
		if (costsPage?.items && costsPage.items.length > 0) {
			store.syncItems(costsPage.items);
		}
	}, [costsPage?.items, store]);

	const hasPendingOrFailedSaves = useSyncExternalStore(
		store.subscribe,
		store.getHasPendingOrFailed,
		() => false,
	);
	const hasPendingSaves = useSyncExternalStore(
		store.subscribe,
		store.getHasPending,
		() => false,
	);
	const failedSaveCount = useSyncExternalStore(
		store.subscribe,
		store.getFailedCount,
		() => 0,
	);
	const liveAnnouncement = useSyncExternalStore(
		store.subscribe,
		store.getLiveAnnouncement,
		() => "",
	);

	// Reconcile costsSummary with the server once the edit queue has been idle for 2s
	useEffect(() => {
		if (!workspaceId || !isReadyForCosts) return;
		const isEditingOrSaving = hasPendingSaves || activeCostMutations > 0;
		if (isEditingOrSaving) {
			hadCostActivityRef.current = true;
			return;
		}
		if (!hadCostActivityRef.current) return;

		const timer = setTimeout(() => {
			hadCostActivityRef.current = false;
			void queryClient.invalidateQueries({
				queryKey: reportKeys.costsSummary(workspaceId, reportId),
			});
		}, 2_000);

		return () => clearTimeout(timer);
	}, [
		workspaceId,
		reportId,
		isReadyForCosts,
		hasPendingSaves,
		activeCostMutations,
		queryClient,
	]);

	const [pendingNavigationHref, setPendingNavigationHref] = useState<
		string | null
	>(null);

	// Warn before closing/reloading the tab ONLY while a save is pending or failed
	useEffect(() => {
		if (!hasPendingOrFailedSaves) return;
		const handleBeforeUnload = (event: BeforeUnloadEvent) => {
			event.preventDefault();
			event.returnValue = "";
		};
		window.addEventListener("beforeunload", handleBeforeUnload);
		return () => {
			window.removeEventListener("beforeunload", handleBeforeUnload);
		};
	}, [hasPendingOrFailedSaves]);

	// In-app confirmation for link navigation while a save is pending or failed
	useEffect(() => {
		if (!hasPendingOrFailedSaves) return;
		const handleDocumentClick = (event: MouseEvent) => {
			if (
				event.defaultPrevented ||
				event.button !== 0 ||
				event.metaKey ||
				event.ctrlKey ||
				event.shiftKey ||
				event.altKey
			) {
				return;
			}
			const target = event.target;
			if (!(target instanceof Element)) return;
			const anchor = target.closest("a[href]");
			if (!(anchor instanceof HTMLAnchorElement)) return;
			const href = anchor.getAttribute("href");
			if (!href || href.startsWith("#") || anchor.target === "_blank") return;
			const resolved = new URL(anchor.href, window.location.href);
			if (resolved.origin !== window.location.origin) return;
			const nextPath = `${resolved.pathname}${resolved.search}${resolved.hash}`;
			const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
			if (nextPath === currentPath) return;

			event.preventDefault();
			event.stopPropagation();
			setPendingNavigationHref(nextPath);
		};

		document.addEventListener("click", handleDocumentClick, true);
		return () => {
			document.removeEventListener("click", handleDocumentClick, true);
		};
	}, [hasPendingOrFailedSaves]);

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

	const handleMissingOnlyChange = useCallback(
		(checked: boolean) => {
			updateQueryParams((params) => {
				if (checked) {
					params.set("missingOnly", "true");
				} else {
					params.delete("missingOnly");
				}
				params.delete("page");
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
					params.set("sortBy", primary.id as ReportCostSortField);
					params.set("sortDir", primary.desc ? "desc" : "asc");
				}
				params.delete("page");
			});
		},
		[updateQueryParams],
	);

	const handlePageChange = useCallback(
		(nextPage: number) => {
			updateQueryParams((params) => {
				if (nextPage <= 1) {
					params.delete("page");
				} else {
					params.set("page", String(nextPage));
				}
			});
		},
		[updateQueryParams],
	);

	const handlePageSizeChange = useCallback(
		(nextPageSize: number) => {
			updateQueryParams((params) => {
				if (nextPageSize === DEFAULT_PAGE_SIZE) {
					params.delete("pageSize");
				} else {
					params.set("pageSize", String(nextPageSize));
				}
				params.delete("page");
			});
		},
		[updateQueryParams],
	);

	const handleClearFilters = useCallback(() => {
		setSearch("");
		updateQueryParams((params) => {
			params.delete("search");
			params.delete("missingOnly");
			params.delete("page");
		});
	}, [updateQueryParams]);

	const mappedReportError = isReportError
		? toReportApiError(reportError)
		: null;
	const showInitialLoading =
		isUserLoading || (Boolean(workspaceId) && isReportLoading);

	if (mappedReportError?.kind === "not_found") {
		return (
			<ReportWizardShell
				pageTitle="Verify Costs"
				currentStepIndex={2}
				reportId={reportId}
				maxWidthClassName="max-w-7xl"
				cardClassName="max-w-7xl"
				footer={
					!showInitialLoading && isReadyForCosts && report ? (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}`} />}
							>
								Back
							</Button>
							{hasPendingSaves ? (
								<Tooltip>
									<TooltipTrigger
										render={
											<Button
												type="button"
												aria-disabled="true"
												className="cursor-not-allowed opacity-50"
												onClick={(e) => e.preventDefault()}
											>
												Saving...
											</Button>
										}
									/>
									<TooltipContent>Saving...</TooltipContent>
								</Tooltip>
							) : (
								<Button
									nativeButton={false}
									render={<Link href={`/reports/${reportId}/fixed-costs`} />}
								>
									Continue
								</Button>
							)}
						</>
					) : (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}`} />}
							>
								Back
							</Button>
							<Button type="button" disabled>
								Continue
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
				pageTitle="Verify Costs"
				currentStepIndex={2}
				reportId={reportId}
				maxWidthClassName="max-w-7xl"
				cardClassName="max-w-7xl"
				footer={
					!showInitialLoading && isReadyForCosts && report ? (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}`} />}
							>
								Back
							</Button>
							{hasPendingSaves ? (
								<Tooltip>
									<TooltipTrigger
										render={
											<Button
												type="button"
												aria-disabled="true"
												className="cursor-not-allowed opacity-50"
												onClick={(e) => e.preventDefault()}
											>
												Saving...
											</Button>
										}
									/>
									<TooltipContent>Saving...</TooltipContent>
								</Tooltip>
							) : (
								<Button
									nativeButton={false}
									render={<Link href={`/reports/${reportId}/fixed-costs`} />}
								>
									Continue
								</Button>
							)}
						</>
					) : (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}`} />}
							>
								Back
							</Button>
							<Button type="button" disabled>
								Continue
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
		debouncedSearch.length > 0 || parsedQuery.missingOnly,
	);
	const totalCostFormatted = formatSignedCents(summary?.totalCostCents ?? 0);
	const missingCogsCount = summary?.missingCogsVariants ?? 0;

	return (
		<TooltipProvider>
			<div className="sr-only" aria-live="polite" aria-atomic="true">
				{liveAnnouncement}
			</div>

			<ReportWizardShell
				pageTitle="Verify Costs"
				currentStepIndex={2}
				reportId={reportId}
				maxWidthClassName="max-w-7xl"
				cardClassName="max-w-7xl"
				footer={
					!showInitialLoading && isReadyForCosts && report ? (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}`} />}
							>
								Back
							</Button>
							{hasPendingSaves ? (
								<Tooltip>
									<TooltipTrigger
										render={
											<Button
												type="button"
												aria-disabled="true"
												className="cursor-not-allowed opacity-50"
												onClick={(e) => e.preventDefault()}
											>
												Saving...
											</Button>
										}
									/>
									<TooltipContent>Saving...</TooltipContent>
								</Tooltip>
							) : (
								<Button
									nativeButton={false}
									render={<Link href={`/reports/${reportId}/fixed-costs`} />}
								>
									Continue
								</Button>
							)}
						</>
					) : (
						<>
							<Button
								nativeButton={false}
								variant="outline"
								render={<Link href={`/reports/${reportId}`} />}
							>
								Back
							</Button>
							<Button type="button" disabled>
								Continue
							</Button>
						</>
					)
				}
			>
				{showInitialLoading || !isReadyForCosts ? (
					<div className="flex flex-col gap-6">
						<div className="flex flex-col gap-2">
							<Skeleton className="h-7 w-64" />
							<Skeleton className="h-4 w-48" />
						</div>
						<Skeleton className="h-72 w-full rounded-xl" />
						<Skeleton className="h-20 w-full rounded-xl" />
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

						{failedSaveCount > 0 ? (
							<Alert variant="destructive">
								<AlertDescription className="flex w-full flex-wrap items-center justify-between gap-3">
									<span>
										{failedSaveCount}{" "}
										{failedSaveCount === 1
											? "change failed to save."
											: "changes failed to save."}
									</span>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => store.retryAllFailed()}
									>
										Retry all
									</Button>
								</AlertDescription>
							</Alert>
						) : null}

						{!isSummaryLoading && !isSummaryError && missingCogsCount > 0 ? (
							<Alert variant="warning">
								<AlertDescription className="text-foreground">
									{missingCogsCount}{" "}
									{missingCogsCount === 1
										? "variant has no COGS. You can continue, but its cost counts as 0."
										: "variants have no COGS. You can continue, but their cost counts as 0."}
								</AlertDescription>
							</Alert>
						) : null}

						{isCostsError ? (
							<Empty className="py-12">
								<EmptyHeader>
									<EmptyTitle>Unable to load variant costs</EmptyTitle>
									<EmptyDescription>
										{toReportApiError(costsError).userMessage}
									</EmptyDescription>
								</EmptyHeader>
								<EmptyContent>
									<Button
										type="button"
										variant="outline"
										onClick={() => void refetchCosts()}
									>
										<RefreshIcon className="size-4" />
										Retry
									</Button>
								</EmptyContent>
							</Empty>
						) : (
							<ReportCostsTable
								items={costsPage?.items ?? []}
								store={store}
								total={costsPage?.total ?? 0}
								page={parsedQuery.page}
								pageSize={parsedQuery.pageSize}
								search={search}
								sorting={sorting}
								isDone={isDone}
								isLoading={isCostsLoading}
								isRefetching={isCostsFetching && !isCostsLoading}
								toolbarRight={
									<div className="flex items-center gap-2.5">
										<Switch
											id="missing-costs-only"
											checked={Boolean(parsedQuery.missingOnly)}
											onCheckedChange={handleMissingOnlyChange}
										/>
										<Label
											htmlFor="missing-costs-only"
											className="cursor-pointer text-sm font-normal text-foreground"
										>
											Missing costs only
										</Label>
									</div>
								}
								emptySlot={
									<Empty className="py-12">
										<EmptyHeader>
											<EmptyTitle>
												{hasActiveFilters
													? "No matching variants"
													: "No variant costs in this report"}
											</EmptyTitle>
											<EmptyDescription>
												{hasActiveFilters
													? "Try adjusting your search or turning off the missing costs filter."
													: "This report has no remaining order lines."}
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
								onSearchChange={handleSearchChange}
								onSortingChange={handleSortingChange}
								onPageChange={handlePageChange}
								onPageSizeChange={handlePageSizeChange}
							/>
						)}

						{isSummaryLoading ? (
							<Skeleton className="h-20 w-full rounded-xl" />
						) : isSummaryError ? (
							<div className="flex items-center justify-between rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm">
								<span className="text-muted-foreground">
									Unable to load cost summary KPIs.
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
								columns={3}
								items={[
									{
										key: "totalVariants",
										label: "Variants",
										value: (summary?.totalVariants ?? 0).toLocaleString(),
									},
									{
										key: "missingCogsVariants",
										label: "Missing COGS",
										value: missingCogsCount.toLocaleString(),
										tone: missingCogsCount > 0 ? "warning" : "muted",
									},
									{
										key: "totalCostCents",
										label: "Total cost",
										value: totalCostFormatted.text,
										tone: totalCostFormatted.isNegative
											? "destructive"
											: "default",
									},
								]}
							/>
						)}
					</div>
				) : null}
			</ReportWizardShell>

			<AlertDialog
				open={Boolean(pendingNavigationHref)}
				onOpenChange={(open) => {
					if (!open) setPendingNavigationHref(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Unsaved cost changes</AlertDialogTitle>
						<AlertDialogDescription>
							Some cost saves are still in progress or failed. If you leave now,
							those pending changes may not be saved.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Stay</AlertDialogCancel>
						<AlertDialogAction
							onClick={() => {
								const href = pendingNavigationHref;
								setPendingNavigationHref(null);
								if (href) router.push(href);
							}}
						>
							Leave page
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</TooltipProvider>
	);
}

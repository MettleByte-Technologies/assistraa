"use client";

import { AddIcon, RefreshIcon } from "@assistra/icons";
import type { SortingState } from "@tanstack/react-table";
import {
	type ReportListItemDto,
	reportListQuerySchema,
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
import { toast } from "@workspace/ui/components/toast";
import { TooltipProvider } from "@workspace/ui/components/tooltip";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { useCurrentUser } from "@/features/auth/hooks";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { toReportApiError, toReportSummaryMutationError } from "../errors";
import { useDeleteReportMutation, useReportsQuery } from "../hooks";
import { getReportEntryHref } from "../navigation";
import {
	ReportFilterPopover,
	type ReportFilterValues,
} from "./report-filter-popover";
import { ReportSummaryModal } from "./report-summary-modal";
import { ReportsEmptyState } from "./reports-empty-state";
import { ReportsTable } from "./reports-table";

export function ReportsScreen() {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	const parsedQuery = useMemo(() => {
		const raw = {
			page: searchParams.get("page") ?? undefined,
			pageSize: searchParams.get("pageSize") ?? undefined,
			search: searchParams.get("search") ?? undefined,
			salesChannel: searchParams.get("salesChannel") ?? undefined,
			rangeFrom: searchParams.get("rangeFrom") ?? undefined,
			rangeTo: searchParams.get("rangeTo") ?? undefined,
			sortBy: searchParams.get("sortBy") ?? undefined,
			sortDir: searchParams.get("sortDir") ?? undefined,
		};
		const result = reportListQuerySchema.safeParse(raw);
		return result.success ? result.data : reportListQuerySchema.parse({});
	}, [searchParams]);

	const updateQueryParams = useCallback(
		(mutate: (params: URLSearchParams) => void) => {
			const params = new URLSearchParams(searchParams.toString());
			mutate(params);
			const qs = params.toString();
			const target = pathname.startsWith("/reports") ? "/reports" : pathname;
			router.replace(qs ? `${target}?${qs}` : target, { scroll: false });
		},
		[pathname, router, searchParams],
	);

	const { data: user, isLoading: isUserLoading } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const [search, setSearch] = useState(parsedQuery.search ?? "");
	const debouncedSearch = useDebouncedValue(search.trim(), 250);

	const { data, isLoading, isFetching, isError, error, refetch } =
		useReportsQuery(workspaceId, {
			...parsedQuery,
			search: debouncedSearch || undefined,
		});

	const deleteReportMutation = useDeleteReportMutation(workspaceId ?? "");
	const [viewingReport, setViewingReport] = useState<ReportListItemDto | null>(
		null,
	);
	const [deletingReport, setDeletingReport] =
		useState<ReportListItemDto | null>(null);

	const sorting: SortingState = useMemo(() => {
		if (parsedQuery.sortBy === "name") {
			return [{ id: "name", desc: parsedQuery.sortDir === "desc" }];
		}
		return [];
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
				if (first?.id === "name") {
					params.set("sortBy", "name");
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
		(next: ReportFilterValues) => {
			updateQueryParams((params) => {
				params.delete("page");
				if (next.salesChannel) params.set("salesChannel", next.salesChannel);
				else params.delete("salesChannel");
				if (next.rangeFrom && next.rangeTo) {
					params.set("rangeFrom", next.rangeFrom);
					params.set("rangeTo", next.rangeTo);
				} else {
					params.delete("rangeFrom");
					params.delete("rangeTo");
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
			params.delete("salesChannel");
			params.delete("rangeFrom");
			params.delete("rangeTo");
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
				if (nextPageSize === 20) params.delete("pageSize");
				else params.set("pageSize", String(nextPageSize));
			});
		},
		[updateQueryParams],
	);

	const showInitialLoading =
		isUserLoading || (Boolean(workspaceId) && isLoading);
	const items = data?.items ?? [];
	const total = data?.total ?? 0;

	const hasActiveSearch = debouncedSearch.length > 0;
	const hasActiveFilters = Boolean(
		parsedQuery.salesChannel ||
			(parsedQuery.rangeFrom && parsedQuery.rangeTo) ||
			hasActiveSearch,
	);
	const showEmpty =
		!showInitialLoading &&
		!isError &&
		Boolean(workspaceId) &&
		total === 0 &&
		!hasActiveSearch;

	return (
		<TooltipProvider>
			<div className="flex flex-col gap-6">
				<PageHeader title="Reports" />

				<div className="flex flex-wrap items-center justify-between gap-4">
					<div className="flex flex-col gap-1">
						<h2 className="type-h2 text-foreground">Reports</h2>
						<p className="text-sm text-muted-foreground">
							Review channel reports, date ranges, and order performance.
						</p>
					</div>
					{workspaceId ? (
						<Button nativeButton={false} render={<Link href="/reports/new" />}>
							<AddIcon className="size-4" />
							Create Report
						</Button>
					) : (
						<Button type="button" disabled>
							<AddIcon className="size-4" />
							Create Report
						</Button>
					)}
				</div>

				{isError ? (
					<div className="rounded-2xl border border-border bg-card">
						<Empty className="py-12">
							<EmptyHeader>
								<EmptyTitle>Unable to load reports</EmptyTitle>
								<EmptyDescription>
									{toReportApiError(error).userMessage}
								</EmptyDescription>
							</EmptyHeader>
							<EmptyContent>
								<Button
									type="button"
									variant="outline"
									onClick={() => refetch()}
								>
									<RefreshIcon className="size-4" />
									Retry
								</Button>
							</EmptyContent>
						</Empty>
					</div>
				) : showEmpty ? (
					<ReportsEmptyState
						hasActiveFilters={hasActiveFilters}
						onClearFilters={handleClearFilters}
					/>
				) : (
					<ReportsTable
						workspaceId={workspaceId ?? ""}
						items={items}
						total={total}
						page={parsedQuery.page}
						pageSize={parsedQuery.pageSize}
						search={search}
						sorting={sorting}
						isLoading={showInitialLoading}
						isRefetching={isFetching && !isLoading}
						emptySlot={
							<div className="flex flex-col items-center gap-3 py-4">
								<p className="text-sm font-medium text-foreground">
									No reports match these filters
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
						}
						toolbarRight={
							<ReportFilterPopover
								applied={{
									salesChannel: parsedQuery.salesChannel,
									rangeFrom: parsedQuery.rangeFrom,
									rangeTo: parsedQuery.rangeTo,
								}}
								onApply={handleApplyFilters}
								onClear={() =>
									handleApplyFilters({
										salesChannel: undefined,
										rangeFrom: undefined,
										rangeTo: undefined,
									})
								}
							/>
						}
						onSearchChange={handleSearchChange}
						onSortingChange={handleSortingChange}
						onPageChange={handlePageChange}
						onPageSizeChange={handlePageSizeChange}
						onRowClick={(report) => {
							if (report.status === "DONE") {
								setViewingReport(report);
							} else {
								router.push(getReportEntryHref(report));
							}
						}}
						onViewReport={(report) => setViewingReport(report)}
						onDeleteReport={(report) => setDeletingReport(report)}
					/>
				)}
			</div>

			{viewingReport && workspaceId ? (
				<ReportSummaryModal
					open={Boolean(viewingReport)}
					onOpenChange={(open) => {
						if (!open) setViewingReport(null);
					}}
					mode="view"
					workspaceId={workspaceId}
					report={viewingReport}
				/>
			) : null}

			<AlertDialog
				open={Boolean(deletingReport)}
				onOpenChange={(open) => {
					if (!open && !deleteReportMutation.isPending) {
						setDeletingReport(null);
					}
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							Delete report {deletingReport?.name}?
						</AlertDialogTitle>
						<AlertDialogDescription>
							Delete report {deletingReport?.name}? Its order lines, costs and
							fixed expenses will be removed and those orders can be imported
							again in another report. Products and variants created by the
							import stay in your catalog. This cannot be undone.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={deleteReportMutation.isPending}>
							Cancel
						</AlertDialogCancel>
						<AlertDialogAction
							disabled={deleteReportMutation.isPending}
							className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
							onClick={async () => {
								if (!deletingReport || !workspaceId) return;
								try {
									await deleteReportMutation.mutateAsync(deletingReport.id);
									toast.add({
										title: "Report deleted",
										description: `${deletingReport.name} has been deleted.`,
										type: "success",
									});
									setDeletingReport(null);
									if (items.length <= 1 && parsedQuery.page > 1) {
										handlePageChange(parsedQuery.page - 1);
									}
								} catch (err) {
									toast.add({
										title: toReportSummaryMutationError(err, {
											action: "delete",
										}),
										type: "error",
									});
								}
							}}
						>
							{deleteReportMutation.isPending ? "Deleting..." : "Delete"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</TooltipProvider>
	);
}

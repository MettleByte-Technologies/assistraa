"use client";

import { IconAlertTriangle, IconLoader2 } from "@tabler/icons-react";
import { type MissingSkuGroupDto, normalizeSku } from "@workspace/shared";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@workspace/ui/components/alert";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Skeleton } from "@workspace/ui/components/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@workspace/ui/components/table";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/axios";
import { toReportApiError } from "../errors";
import { useMissingSkusFetcher, useUpdateMissingSkusMutation } from "../hooks";

const BATCH_SIZE = 200;

interface MissingSkuSectionProps {
	workspaceId: string;
	reportId: string;
	importId: string;
	blankSkuRows: number;
	isCancelling?: boolean;
	isSkipping?: boolean;
	onCancelImport: () => void;
	onRequestSkipRemaining: (remainingOrders: number) => void;
	onCompletedToReady: () => void;
}

export function MissingSkuSection({
	workspaceId,
	reportId,
	importId,
	blankSkuRows,
	isCancelling = false,
	isSkipping = false,
	onCancelImport,
	onRequestSkipRemaining,
	onCompletedToReady,
}: MissingSkuSectionProps) {
	const fetchMissingSkus = useMissingSkusFetcher(
		workspaceId,
		reportId,
		importId,
	);
	const updateMutation = useUpdateMissingSkusMutation(
		workspaceId,
		reportId,
		importId,
	);

	const [groups, setGroups] = useState<MissingSkuGroupDto[]>([]);
	const [nextCursor, setNextCursor] = useState<string | null>(null);
	const [isInitialLoading, setIsInitialLoading] = useState(false);
	const [isLoadingMore, setIsLoadingMore] = useState(false);
	const [loadError, setLoadError] = useState<string | null>(null);

	const [skuValues, setSkuValues] = useState<Record<string, string>>({});
	const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
	const [serverWarnings, setServerWarnings] = useState<string[]>([]);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [saveProgress, setSaveProgress] = useState<{
		currentBatch: number;
		totalBatches: number;
	} | null>(null);
	const [remainingOrders, setRemainingOrders] = useState(blankSkuRows);

	const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
	const hasLoadedRef = useRef(false);

	useEffect(() => {
		setRemainingOrders(blankSkuRows);
	}, [blankSkuRows]);

	const loadFirstPage = useCallback(async () => {
		if (!workspaceId || !reportId || !importId) return;
		setIsInitialLoading(true);
		setLoadError(null);
		try {
			const res = await fetchMissingSkus(undefined, BATCH_SIZE);
			setGroups(res.items);
			setNextCursor(res.nextCursor);
		} catch (err) {
			setLoadError(toReportApiError(err).userMessage);
		} finally {
			setIsInitialLoading(false);
		}
	}, [workspaceId, reportId, importId, fetchMissingSkus]);

	useEffect(() => {
		if (!hasLoadedRef.current && workspaceId && reportId && importId) {
			hasLoadedRef.current = true;
			void loadFirstPage();
		}
	}, [workspaceId, reportId, importId, loadFirstPage]);

	const handleLoadMore = async () => {
		if (!nextCursor || isLoadingMore) return;
		setIsLoadingMore(true);
		setLoadError(null);
		try {
			const res = await fetchMissingSkus(nextCursor, BATCH_SIZE);
			setGroups((prev) => {
				const existingKeys = new Set(prev.map((g) => g.groupKey));
				const appended = res.items.filter((g) => !existingKeys.has(g.groupKey));
				return [...prev, ...appended];
			});
			setNextCursor(res.nextCursor);
		} catch (err) {
			setLoadError(toReportApiError(err).userMessage);
		} finally {
			setIsLoadingMore(false);
		}
	};

	const validateGroupSku = (raw: string): string | null => {
		const trimmed = raw.trim();
		if (!trimmed) return null;
		const normalized = normalizeSku(trimmed);
		if ("code" in normalized) {
			return /\s/.test(trimmed)
				? "SKU cannot contain spaces"
				: "SKU cannot exceed 64 characters";
		}
		return null;
	};

	const handleSkuChange = (groupKey: string, value: string) => {
		setSkuValues((prev) => ({ ...prev, [groupKey]: value }));
		setSubmitError(null);
		if (rowErrors[groupKey]) {
			const err = validateGroupSku(value);
			setRowErrors((prev) => {
				const next = { ...prev };
				if (err) next[groupKey] = err;
				else delete next[groupKey];
				return next;
			});
		}
	};

	const handleSkuBlur = (groupKey: string) => {
		const err = validateGroupSku(skuValues[groupKey] ?? "");
		setRowErrors((prev) => {
			const next = { ...prev };
			if (err) next[groupKey] = err;
			else delete next[groupKey];
			return next;
		});
	};

	const duplicateSkuKeys = useMemo(() => {
		const counts = new Map<string, number>();
		for (const group of groups) {
			const raw = (skuValues[group.groupKey] ?? "").trim();
			if (!raw) continue;
			const key = raw.toLowerCase();
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
		const dups = new Set<string>();
		for (const [key, count] of counts) {
			if (count > 1) dups.add(key);
		}
		return dups;
	}, [groups, skuValues]);

	const filledItems = useMemo(() => {
		const items: Array<{ groupKey: string; sku: string }> = [];
		for (const group of groups) {
			const raw = (skuValues[group.groupKey] ?? "").trim();
			if (raw) {
				items.push({ groupKey: group.groupKey, sku: raw });
			}
		}
		return items;
	}, [groups, skuValues]);

	const handleSubmit = async () => {
		if (filledItems.length === 0 || saveProgress) return;

		const nextErrors: Record<string, string> = {};
		for (const item of filledItems) {
			const err = validateGroupSku(item.sku);
			if (err) nextErrors[item.groupKey] = err;
		}
		if (Object.keys(nextErrors).length > 0) {
			setRowErrors((prev) => ({ ...prev, ...nextErrors }));
			return;
		}

		setSubmitError(null);
		setServerWarnings([]);

		const batches: Array<Array<{ groupKey: string; sku: string }>> = [];
		for (let i = 0; i < filledItems.length; i += BATCH_SIZE) {
			batches.push(filledItems.slice(i, i + BATCH_SIZE));
		}

		const collectedWarnings: string[] = [];

		for (let bIdx = 0; bIdx < batches.length; bIdx++) {
			const batch = batches[bIdx] ?? [];
			setSaveProgress({
				currentBatch: bIdx + 1,
				totalBatches: batches.length,
			});

			try {
				const res = await updateMutation.mutateAsync({ items: batch });
				if (res.warnings.length > 0) {
					collectedWarnings.push(...res.warnings);
				}

				const savedKeys = new Set(batch.map((item) => item.groupKey));
				setGroups((prev) => prev.filter((g) => !savedKeys.has(g.groupKey)));
				setSkuValues((prev) => {
					const next = { ...prev };
					for (const key of savedKeys) delete next[key];
					return next;
				});
				setRemainingOrders(res.remainingBlankSkuRows);

				if (res.status === "READY" || res.remainingBlankSkuRows === 0) {
					setSaveProgress(null);
					onCompletedToReady();
					return;
				}
			} catch (err) {
				setSaveProgress(null);
				if (err instanceof ApiError && err.status === 400 && err.issues) {
					const batchErrors: Record<string, string> = {};
					for (const issue of err.issues) {
						if (
							issue.path[0] === "items" &&
							typeof issue.path[1] === "number"
						) {
							const offending = batch[issue.path[1]];
							if (offending) {
								batchErrors[offending.groupKey] =
									"Invalid SKU (no spaces, max 64 characters)";
							}
						}
					}
					if (Object.keys(batchErrors).length > 0) {
						setRowErrors((prev) => ({ ...prev, ...batchErrors }));
					}
					setSubmitError(
						"Some SKUs in this batch were invalid. Fix the highlighted rows and try again.",
					);
					return;
				}
				setSubmitError(toReportApiError(err).userMessage);
				return;
			}
		}

		setSaveProgress(null);
		if (collectedWarnings.length > 0) {
			setServerWarnings(Array.from(new Set(collectedWarnings)));
		}
	};

	const hasAnyRowError = Object.keys(rowErrors).length > 0;
	const isSaving = Boolean(saveProgress);
	const isBusy = isSaving || isCancelling || isSkipping;

	return (
		<div className="flex flex-col gap-5">
			<div className="flex flex-wrap items-end justify-between gap-2">
				<div className="flex flex-col gap-1">
					<h2 className="type-h2 text-foreground">
						{remainingOrders.toLocaleString()}{" "}
						{remainingOrders === 1 ? "order needs" : "orders need"} a SKU
					</h2>
					<p className="text-sm text-muted-foreground">
						Assign a SKU to each product variant below to match your catalog, or
						skip remaining orders to exclude them from this import.
					</p>
				</div>
				{!isInitialLoading && groups.length > 0 ? (
					<span className="text-xs text-muted-foreground tabular-nums">
						{groups.length.toLocaleString()}
						{nextCursor ? "+" : ""} variants
					</span>
				) : null}
			</div>

			{duplicateSkuKeys.size > 0 ? (
				<Alert variant="warning">
					<IconAlertTriangle className="size-4" aria-hidden="true" />
					<AlertTitle>Same SKU used for more than one product</AlertTitle>
					<AlertDescription>
						One or more SKUs are entered for multiple product groups. Finalize
						will link the SKU to the first matching product.
					</AlertDescription>
				</Alert>
			) : null}

			{serverWarnings.length > 0 ? (
				<Alert variant="warning">
					<AlertTitle>SKU assignment notice</AlertTitle>
					<AlertDescription>
						<ul className="list-disc pl-4">
							{serverWarnings.map((w) => (
								<li key={w}>{w}</li>
							))}
						</ul>
					</AlertDescription>
				</Alert>
			) : null}

			{loadError || submitError ? (
				<Alert variant="destructive">
					<AlertTitle>Unable to save SKUs</AlertTitle>
					<AlertDescription>{submitError ?? loadError}</AlertDescription>
				</Alert>
			) : null}

			{isInitialLoading ? (
				<div className="flex flex-col gap-2">
					{["s1", "s2", "s3", "s4"].map((k) => (
						<Skeleton key={k} className="h-12 w-full rounded-lg" />
					))}
				</div>
			) : groups.length === 0 ? (
				<div className="rounded-xl border border-border px-4 py-8 text-center text-sm text-muted-foreground">
					No missing-SKU variants remain
				</div>
			) : (
				<div className="max-h-[420px] overflow-y-auto rounded-xl border border-border">
					<Table>
						<TableHeader className="sticky top-0 z-10 bg-muted/60 backdrop-blur-xs">
							<TableRow className="hover:bg-transparent">
								<TableHead className="h-9 px-3 text-xs font-medium text-muted-foreground">
									Product &amp; Variant
								</TableHead>
								<TableHead className="h-9 w-24 px-3 text-right text-xs font-medium text-muted-foreground">
									Orders
								</TableHead>
								<TableHead className="h-9 w-64 px-3 text-xs font-medium text-muted-foreground">
									SKU
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{groups.map((group, idx) => {
								const val = skuValues[group.groupKey] ?? "";
								const trimmedLower = val.trim().toLowerCase();
								const isDup =
									trimmedLower.length > 0 && duplicateSkuKeys.has(trimmedLower);
								const err = rowErrors[group.groupKey];
								const variantLabel = group.variantName ?? "Default variant";

								return (
									<TableRow key={group.groupKey}>
										<TableCell className="max-w-[280px] px-3 py-2.5 align-middle">
											<p
												className="truncate text-sm font-medium text-foreground"
												title={group.productName}
											>
												{group.productName}
											</p>
											<p className="truncate text-xs text-muted-foreground">
												{variantLabel}
											</p>
										</TableCell>
										<TableCell className="px-3 py-2.5 text-right align-middle text-xs text-muted-foreground tabular-nums">
											{group.rowCount.toLocaleString()}
										</TableCell>
										<TableCell className="px-3 py-2.5 align-middle">
											<div className="flex flex-col gap-1">
												<Input
													ref={(el) => {
														if (el) inputRefs.current.set(group.groupKey, el);
														else inputRefs.current.delete(group.groupKey);
													}}
													value={val}
													placeholder="Enter SKU"
													aria-label={`SKU for ${group.productName} ${variantLabel}`}
													aria-invalid={Boolean(err)}
													disabled={isBusy}
													className="h-8 text-sm"
													onChange={(e) =>
														handleSkuChange(group.groupKey, e.target.value)
													}
													onBlur={() => handleSkuBlur(group.groupKey)}
													onKeyDown={(e) => {
														if (e.key === "Enter") {
															e.preventDefault();
															const nextGroup = groups[idx + 1];
															if (nextGroup) {
																inputRefs.current
																	.get(nextGroup.groupKey)
																	?.focus();
															}
														}
													}}
												/>
												{err ? (
													<p role="alert" className="text-xs text-destructive">
														{err}
													</p>
												) : isDup ? (
													<p className="text-xs text-amber-600 dark:text-amber-400">
														Used for more than one product
													</p>
												) : null}
											</div>
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
				</div>
			)}

			{nextCursor ? (
				<div className="flex justify-center">
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={isLoadingMore || isBusy}
						onClick={() => void handleLoadMore()}
					>
						{isLoadingMore ? (
							<>
								<IconLoader2
									className="size-4 animate-spin"
									aria-hidden="true"
								/>
								Loading more...
							</>
						) : (
							"Load more"
						)}
					</Button>
				</div>
			) : null}

			<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
				<Button
					type="button"
					variant="ghost"
					disabled={isBusy}
					onClick={onCancelImport}
				>
					{isCancelling ? "Cancelling..." : "Cancel import"}
				</Button>
				<div className="flex flex-wrap items-center gap-2">
					<Button
						type="button"
						variant="outline"
						disabled={isBusy}
						onClick={() => onRequestSkipRemaining(remainingOrders)}
					>
						{isSkipping ? "Skipping..." : "Skip remaining"}
					</Button>
					<Button
						type="button"
						disabled={filledItems.length === 0 || hasAnyRowError || isBusy}
						onClick={() => void handleSubmit()}
					>
						{saveProgress
							? `Saving ${saveProgress.currentBatch} of ${saveProgress.totalBatches}...`
							: `Submit (${filledItems.length})`}
					</Button>
				</div>
			</div>
		</div>
	);
}

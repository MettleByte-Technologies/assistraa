"use client";

import { IconAlertTriangle, IconLoader2 } from "@tabler/icons-react";
import { type MissingSkuGroupDto, normalizeSku } from "@workspace/shared";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@workspace/ui/components/alert";
import { Button } from "@workspace/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/axios";
import { toReportApiError } from "../errors";
import { useMissingSkusFetcher, useUpdateMissingSkusMutation } from "../hooks";

const BATCH_SIZE = 200;

interface MissingSkuModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	workspaceId: string;
	reportId: string;
	importId: string;
	blankSkuRows: number;
	onRequestSkipRemaining: (remainingOrders: number) => void;
	onCompletedToReady: () => void;
}

export function MissingSkuModal({
	open,
	onOpenChange,
	workspaceId,
	reportId,
	importId,
	blankSkuRows,
	onRequestSkipRemaining,
	onCompletedToReady,
}: MissingSkuModalProps) {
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
		if (open && groups.length === 0 && !isInitialLoading) {
			void loadFirstPage();
		}
	}, [open, groups.length, isInitialLoading, loadFirstPage]);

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
				? "SKU cannot contain spaces."
				: "SKU cannot exceed 64 characters.";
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

	// Detect duplicate SKUs typed across multiple groups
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
					onOpenChange(false);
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
									"Invalid SKU (no spaces, max 64 characters).";
							}
						}
					}
					if (Object.keys(batchErrors).length > 0) {
						setRowErrors((prev) => ({ ...prev, ...batchErrors }));
					}
					setSubmitError(
						"Some SKUs in this batch were invalid. Please fix them.",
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

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => !isSaving && onOpenChange(next)}
		>
			<DialogContent className="flex max-h-[85vh] flex-col gap-0 p-0 sm:max-w-3xl">
				<DialogHeader className="border-b border-border px-6 py-4">
					<DialogTitle>Add Missing SKU</DialogTitle>
					<DialogDescription>
						{groups.length.toLocaleString()}
						{nextCursor ? "+" : ""} product variants shown •{" "}
						{remainingOrders.toLocaleString()} orders affected
					</DialogDescription>
				</DialogHeader>

				<div className="flex-1 overflow-y-auto px-6 py-4">
					{duplicateSkuKeys.size > 0 ? (
						<Alert variant="warning" className="mb-4">
							<IconAlertTriangle className="size-4" aria-hidden="true" />
							<AlertTitle>Same SKU used for more than one product</AlertTitle>
							<AlertDescription>
								One or more SKUs are entered for multiple product groups. You
								can still submit; finalize will link the SKU to the first
								matching product.
							</AlertDescription>
						</Alert>
					) : null}

					{serverWarnings.length > 0 ? (
						<Alert variant="warning" className="mb-4">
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
						<Alert variant="destructive" className="mb-4">
							<AlertTitle>Error</AlertTitle>
							<AlertDescription>{submitError ?? loadError}</AlertDescription>
						</Alert>
					) : null}

					{isInitialLoading ? (
						<div className="flex flex-col gap-3">
							{["s1", "s2", "s3", "s4"].map((k) => (
								<Skeleton key={k} className="h-14 w-full" />
							))}
						</div>
					) : groups.length === 0 ? (
						<p className="py-8 text-center text-sm text-muted-foreground">
							No missing-SKU groups remain.
						</p>
					) : (
						<div className="flex flex-col divide-y divide-border">
							{groups.map((group, idx) => {
								const val = skuValues[group.groupKey] ?? "";
								const trimmedLower = val.trim().toLowerCase();
								const isDup =
									trimmedLower.length > 0 && duplicateSkuKeys.has(trimmedLower);
								const err = rowErrors[group.groupKey];
								const variantLabel = group.variantName ?? "Default variant";

								return (
									<div
										key={group.groupKey}
										className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
									>
										<div className="min-w-0 flex-1">
											<p
												className="truncate text-sm text-foreground"
												title={group.productName}
											>
												{group.productName}
											</p>
											<div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
												<span className="font-semibold text-foreground">
													{variantLabel}
												</span>
												<span>•</span>
												<span className="tabular-nums">
													{group.rowCount.toLocaleString()}{" "}
													{group.rowCount === 1 ? "order" : "orders"}
												</span>
											</div>
										</div>

										<div className="flex w-full flex-col gap-1 sm:w-60">
											<Input
												ref={(el) => {
													if (el) inputRefs.current.set(group.groupKey, el);
													else inputRefs.current.delete(group.groupKey);
												}}
												value={val}
												placeholder="Add SKU"
												aria-label={`SKU for ${group.productName} ${variantLabel}`}
												aria-invalid={Boolean(err)}
												disabled={isSaving}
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
									</div>
								);
							})}
						</div>
					)}

					{nextCursor ? (
						<div className="mt-4 flex justify-center">
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={isLoadingMore || isSaving}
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
				</div>

				<DialogFooter className="sticky bottom-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-6 py-4 sm:justify-between">
					<Button
						type="button"
						variant="outline"
						disabled={isSaving}
						onClick={() => onRequestSkipRemaining(remainingOrders)}
					>
						Skip remaining
					</Button>
					<div className="flex items-center gap-2">
						<Button
							type="button"
							variant="ghost"
							disabled={isSaving}
							onClick={() => onOpenChange(false)}
						>
							Close
						</Button>
						<Button
							type="button"
							disabled={filledItems.length === 0 || hasAnyRowError || isSaving}
							onClick={() => void handleSubmit()}
						>
							{saveProgress
								? `Saving ${saveProgress.currentBatch} of ${saveProgress.totalBatches}...`
								: `Submit (${filledItems.length})`}
						</Button>
					</div>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

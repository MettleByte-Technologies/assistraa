"use client";

import {
	applyCostSaveError,
	applyCostSaveSuccess,
	type CostRowState,
	changeCostFieldDraft,
	createCostRowState,
	type EnqueuedCostSave,
	enqueueCostSave,
	getRowFailedSaves,
	hasRowFailedSave,
	hasRowPendingSave,
	type PatchReportVariantCostInput,
	type ReportCostEditableField,
	type ReportVariantCostDto,
	retryCostSave,
	revertCostFieldDraft,
	setCostFieldValidationError,
} from "@workspace/shared";
import { toast } from "@workspace/ui/components/toast";
import { toPatchReportCostError } from "./errors";

export type PatchCostFn = (
	variantId: string,
	input: PatchReportVariantCostInput,
) => Promise<ReportVariantCostDto>;

export interface CostQueueStore {
	subscribe: (listener: () => void) => () => void;
	syncItems: (items: ReportVariantCostDto[]) => void;
	updateConfig: (config: { isDone: boolean; onPatchCost: PatchCostFn }) => void;
	getRow: (variantId: string) => CostRowState | undefined;
	getHasPendingOrFailed: () => boolean;
	getHasPending: () => boolean;
	getFailedCount: () => number;
	getLiveAnnouncement: () => string;
	changeField: (
		variantId: string,
		field: ReportCostEditableField,
		rawValue: string,
	) => void;
	setValidationError: (
		variantId: string,
		field: ReportCostEditableField,
		message: string,
	) => void;
	revertField: (variantId: string, field: ReportCostEditableField) => void;
	commitField: (
		variantId: string,
		field: ReportCostEditableField,
		cents: number,
	) => void;
	retryRow: (variantId: string) => void;
	retryAllFailed: () => void;
}

export function createCostQueueStore(initialConfig: {
	isDone: boolean;
	onPatchCost: PatchCostFn;
}): CostQueueStore {
	let rowStates: Record<string, CostRowState> = {};
	const rowQueues: Record<string, Promise<void>> = {};
	const listeners = new Set<() => void>();
	let hasPendingOrFailed = false;
	let hasPending = false;
	let failedCount = 0;
	let liveAnnouncement = "";
	let config = initialConfig;

	const recomputePendingOrFailed = () => {
		let pending = false;
		let failed = 0;
		for (const row of Object.values(rowStates)) {
			if (hasRowPendingSave(row)) pending = true;
			failed += getRowFailedSaves(row).length;
		}
		hasPending = pending;
		failedCount = failed;
		hasPendingOrFailed = pending || failed > 0;
	};

	const notify = () => {
		recomputePendingOrFailed();
		for (const listener of listeners) {
			listener();
		}
	};

	const executeQueuedRequest = (
		variantId: string,
		request: EnqueuedCostSave,
	) => {
		liveAnnouncement = "Saving cost...";
		notify();

		const previousChain = rowQueues[variantId] ?? Promise.resolve();
		const nextChain = previousChain.then(async () => {
			try {
				const updated = await config.onPatchCost(variantId, request.payload);
				const current = rowStates[variantId];
				if (current) {
					rowStates = {
						...rowStates,
						[variantId]: applyCostSaveSuccess(current, request, updated),
					};
				}
				liveAnnouncement = "Cost saved";
				notify();
			} catch (error) {
				const message = toPatchReportCostError(error, {
					isDone: config.isDone,
				});
				toast.add({
					title: message,
					type: "error",
				});
				const current = rowStates[variantId];
				if (current) {
					rowStates = {
						...rowStates,
						[variantId]: applyCostSaveError(current, request, message),
					};
				}
				liveAnnouncement = "Error saving cost";
				notify();
			}
		});

		rowQueues[variantId] = nextChain.catch(() => {});
	};

	return {
		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},

		syncItems(items) {
			let changed = false;
			const next = { ...rowStates };
			for (const item of items) {
				if (!next[item.variantId]) {
					next[item.variantId] = createCostRowState(item);
					changed = true;
				}
			}
			if (changed) {
				rowStates = next;
				notify();
			}
		},

		updateConfig(nextConfig) {
			config = nextConfig;
		},

		getRow(variantId) {
			return rowStates[variantId];
		},

		getHasPendingOrFailed() {
			return hasPendingOrFailed;
		},

		getHasPending() {
			return hasPending;
		},

		getFailedCount() {
			return failedCount;
		},

		getLiveAnnouncement() {
			return liveAnnouncement;
		},

		changeField(variantId, field, rawValue) {
			const current = rowStates[variantId];
			if (!current) return;
			rowStates = {
				...rowStates,
				[variantId]: changeCostFieldDraft(current, field, rawValue),
			};
			notify();
		},

		setValidationError(variantId, field, message) {
			const current = rowStates[variantId];
			if (!current) return;
			rowStates = {
				...rowStates,
				[variantId]: setCostFieldValidationError(current, field, message),
			};
			liveAnnouncement = "Error: invalid cost amount";
			notify();
		},

		revertField(variantId, field) {
			const current = rowStates[variantId];
			if (!current) return;
			rowStates = {
				...rowStates,
				[variantId]: revertCostFieldDraft(current, field),
			};
			notify();
		},

		commitField(variantId, field, cents) {
			const current = rowStates[variantId];
			if (!current) return;
			const { nextState, request } = enqueueCostSave(current, field, cents);
			rowStates = {
				...rowStates,
				[variantId]: nextState,
			};
			executeQueuedRequest(variantId, request);
		},

		retryRow(variantId) {
			const current = rowStates[variantId];
			if (!current) return;
			const retried = retryCostSave(current);
			if (!retried) return;
			rowStates = {
				...rowStates,
				[variantId]: retried.nextState,
			};
			executeQueuedRequest(variantId, retried.request);
		},

		retryAllFailed() {
			const requestsToRun: Array<{
				variantId: string;
				request: EnqueuedCostSave;
			}> = [];
			const nextRowStates = { ...rowStates };

			for (const [variantId, row] of Object.entries(rowStates)) {
				let current = row;
				while (hasRowFailedSave(current)) {
					const retried = retryCostSave(current);
					if (!retried) break;
					current = retried.nextState;
					requestsToRun.push({ variantId, request: retried.request });
				}
				nextRowStates[variantId] = current;
			}

			if (requestsToRun.length === 0) return;
			rowStates = nextRowStates;
			for (const item of requestsToRun) {
				executeQueuedRequest(item.variantId, item.request);
			}
		},
	};
}

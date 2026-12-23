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
	getEffectiveUnitTotalCostCents: (
		variantId: string,
		fallbackCents: number,
	) => number;
	getEffectiveCogsMissing: (variantId: string, fallback: boolean) => boolean;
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
	let optimisticFields: Record<
		string,
		Partial<Record<ReportCostEditableField, number>>
	> = {};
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

	const clearOptimisticFieldIfDone = (
		variantId: string,
		field: ReportCostEditableField,
		seq: number,
	) => {
		const row = rowStates[variantId];
		if (!row || row.editSeq[field] !== seq) return;
		const currentOpt = optimisticFields[variantId];
		if (!currentOpt || currentOpt[field] === undefined) return;
		const nextOpt = { ...currentOpt };
		delete nextOpt[field];
		optimisticFields = { ...optimisticFields, [variantId]: nextOpt };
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
					clearOptimisticFieldIfDone(
						variantId,
						request.field,
						request.fieldSeq,
					);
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
					clearOptimisticFieldIfDone(
						variantId,
						request.field,
						request.fieldSeq,
					);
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

		getEffectiveUnitTotalCostCents(variantId, fallbackCents) {
			const row = rowStates[variantId];
			if (!row) return fallbackCents;
			const opt = optimisticFields[variantId];
			if (!opt) return row.unitTotalCostCents;
			let delta = 0;
			for (const [fieldKey, optVal] of Object.entries(opt)) {
				if (optVal === undefined) continue;
				const field = fieldKey as ReportCostEditableField;
				delta += optVal - row.saved[field];
			}
			return row.unitTotalCostCents + delta;
		},

		getEffectiveCogsMissing(variantId, fallback) {
			const row = rowStates[variantId];
			if (!row) return fallback;
			const optCogs = optimisticFields[variantId]?.cogs;
			if (optCogs !== undefined) {
				return optCogs === 0;
			}
			return row.cogsMissing;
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
			const currentOpt = optimisticFields[variantId];
			if (currentOpt && currentOpt[field] !== undefined) {
				const nextOpt = { ...currentOpt };
				delete nextOpt[field];
				optimisticFields = { ...optimisticFields, [variantId]: nextOpt };
			}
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
			optimisticFields = {
				...optimisticFields,
				[variantId]: {
					...optimisticFields[variantId],
					[field]: cents,
				},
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
			optimisticFields = {
				...optimisticFields,
				[variantId]: {
					...optimisticFields[variantId],
					[retried.request.field]: retried.request.cents,
				},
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
					optimisticFields = {
						...optimisticFields,
						[variantId]: {
							...optimisticFields[variantId],
							[retried.request.field]: retried.request.cents,
						},
					};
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

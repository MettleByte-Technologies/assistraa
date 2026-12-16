import { MAX_MONEY_CENTS } from "../ecommerce/ecommerce.schema";
import type {
	PatchReportVariantCostInput,
	ReportVariantCostDto,
} from "./reports.schema";

export const REPORT_COST_EDITABLE_FIELDS = [
	"cogs",
	"prepAndLabel",
	"channelInbound",
	"shippingCost",
	"inboundWarehouse",
	"otherCosts",
] as const;

export type ReportCostEditableField =
	(typeof REPORT_COST_EDITABLE_FIELDS)[number];

export interface CostRowState {
	variantId: string;
	saved: Record<ReportCostEditableField, number>;
	drafts: Record<ReportCostEditableField, string>;
	editSeq: Record<ReportCostEditableField, number>;
	saving: Record<ReportCostEditableField, boolean>;
	validationErrors: Partial<Record<ReportCostEditableField, string>>;
	saveErrors: Partial<Record<ReportCostEditableField, string>>;
	failedSaves: Partial<Record<ReportCostEditableField, EnqueuedCostSave>>;
	overallSeq: number;
	sellerFeeCents: number;
	unitTotalCostCents: number;
	cogsMissing: boolean;
}

export interface EnqueuedCostSave {
	variantId: string;
	field: ReportCostEditableField;
	cents: number;
	payload: PatchReportVariantCostInput;
	fieldSeq: number;
	overallSeq: number;
}

export function formatCostCentsForInput(cents: number): string {
	return (cents / 100).toFixed(2);
}

export function createCostRowState(dto: ReportVariantCostDto): CostRowState {
	return {
		variantId: dto.variantId,
		saved: {
			cogs: dto.cogs,
			prepAndLabel: dto.prepAndLabel,
			channelInbound: dto.channelInbound,
			shippingCost: dto.shippingCost,
			inboundWarehouse: dto.inboundWarehouse,
			otherCosts: dto.otherCosts,
		},
		drafts: {
			cogs: formatCostCentsForInput(dto.cogs),
			prepAndLabel: formatCostCentsForInput(dto.prepAndLabel),
			channelInbound: formatCostCentsForInput(dto.channelInbound),
			shippingCost: formatCostCentsForInput(dto.shippingCost),
			inboundWarehouse: formatCostCentsForInput(dto.inboundWarehouse),
			otherCosts: formatCostCentsForInput(dto.otherCosts),
		},
		editSeq: {
			cogs: 0,
			prepAndLabel: 0,
			channelInbound: 0,
			shippingCost: 0,
			inboundWarehouse: 0,
			otherCosts: 0,
		},
		saving: {
			cogs: false,
			prepAndLabel: false,
			channelInbound: false,
			shippingCost: false,
			inboundWarehouse: false,
			otherCosts: false,
		},
		validationErrors: {},
		saveErrors: {},
		failedSaves: {},
		overallSeq: 0,
		sellerFeeCents: dto.sellerFeeCents,
		unitTotalCostCents: dto.unitTotalCostCents,
		cogsMissing: dto.cogsMissing,
	};
}

export function hasRowPendingSave(state: CostRowState): boolean {
	return REPORT_COST_EDITABLE_FIELDS.some((field) => state.saving[field]);
}

export function hasRowFailedSave(state: CostRowState): boolean {
	return REPORT_COST_EDITABLE_FIELDS.some((field) =>
		Boolean(state.failedSaves[field]),
	);
}

export function getRowFailedSaves(state: CostRowState): EnqueuedCostSave[] {
	const failed: EnqueuedCostSave[] = [];
	for (const field of REPORT_COST_EDITABLE_FIELDS) {
		const req = state.failedSaves[field];
		if (req) failed.push(req);
	}
	return failed;
}

export function changeCostFieldDraft(
	state: CostRowState,
	field: ReportCostEditableField,
	rawText: string,
): CostRowState {
	const nextValidation = { ...state.validationErrors };
	delete nextValidation[field];
	const nextSaveErrors = { ...state.saveErrors };
	delete nextSaveErrors[field];
	const nextFailedSaves = { ...state.failedSaves };
	delete nextFailedSaves[field];
	return {
		...state,
		drafts: {
			...state.drafts,
			[field]: rawText,
		},
		editSeq: {
			...state.editSeq,
			[field]: state.editSeq[field] + 1,
		},
		validationErrors: nextValidation,
		saveErrors: nextSaveErrors,
		failedSaves: nextFailedSaves,
	};
}

export function setCostFieldValidationError(
	state: CostRowState,
	field: ReportCostEditableField,
	errorMessage: string,
): CostRowState {
	return {
		...state,
		validationErrors: {
			...state.validationErrors,
			[field]: errorMessage,
		},
	};
}

export function revertCostFieldDraft(
	state: CostRowState,
	field: ReportCostEditableField,
): CostRowState {
	const nextValidation = { ...state.validationErrors };
	delete nextValidation[field];
	const nextSaveErrors = { ...state.saveErrors };
	delete nextSaveErrors[field];
	const nextFailedSaves = { ...state.failedSaves };
	delete nextFailedSaves[field];
	return {
		...state,
		drafts: {
			...state.drafts,
			[field]: formatCostCentsForInput(state.saved[field]),
		},
		editSeq: {
			...state.editSeq,
			[field]: state.editSeq[field] + 1,
		},
		validationErrors: nextValidation,
		saveErrors: nextSaveErrors,
		failedSaves: nextFailedSaves,
	};
}

export function enqueueCostSave(
	state: CostRowState,
	field: ReportCostEditableField,
	cents: number,
): { nextState: CostRowState; request: EnqueuedCostSave } {
	if (!Number.isInteger(cents) || cents < 0 || cents > MAX_MONEY_CENTS) {
		throw new RangeError(`Invalid cost cents: ${cents}`);
	}
	const fieldSeq = state.editSeq[field];
	const overallSeq = state.overallSeq + 1;
	const nextSaveErrors = { ...state.saveErrors };
	delete nextSaveErrors[field];
	const nextValidation = { ...state.validationErrors };
	delete nextValidation[field];
	const nextFailedSaves = { ...state.failedSaves };
	delete nextFailedSaves[field];

	return {
		nextState: {
			...state,
			saving: {
				...state.saving,
				[field]: true,
			},
			validationErrors: nextValidation,
			saveErrors: nextSaveErrors,
			failedSaves: nextFailedSaves,
			overallSeq,
		},
		request: {
			variantId: state.variantId,
			field,
			cents,
			payload: { [field]: cents } as PatchReportVariantCostInput,
			fieldSeq,
			overallSeq,
		},
	};
}

export function retryCostSave(
	state: CostRowState,
	field?: ReportCostEditableField,
): { nextState: CostRowState; request: EnqueuedCostSave } | null {
	const target = field ? state.failedSaves[field] : getRowFailedSaves(state)[0];
	if (!target) return null;

	const overallSeq = state.overallSeq + 1;
	const nextSaveErrors = { ...state.saveErrors };
	delete nextSaveErrors[target.field];
	const nextFailedSaves = { ...state.failedSaves };
	delete nextFailedSaves[target.field];

	const request: EnqueuedCostSave = {
		...target,
		overallSeq,
	};

	return {
		nextState: {
			...state,
			saving: {
				...state.saving,
				[target.field]: true,
			},
			saveErrors: nextSaveErrors,
			failedSaves: nextFailedSaves,
			overallSeq,
		},
		request,
	};
}

/**
 * Applies a server PATCH response to the row state.
 * An older response never overwrites a newer typed value or a newer save.
 */
export function applyCostSaveSuccess(
	state: CostRowState,
	request: EnqueuedCostSave,
	serverDto: ReportVariantCostDto,
): CostRowState {
	const isLatestForField = request.fieldSeq === state.editSeq[request.field];
	const isLatestOverall = request.overallSeq === state.overallSeq;

	const nextSaved = { ...state.saved };
	const nextDrafts = { ...state.drafts };
	const nextSaving = { ...state.saving };
	const nextSaveErrors = { ...state.saveErrors };
	const nextFailedSaves = { ...state.failedSaves };

	if (isLatestForField) {
		nextSaved[request.field] = serverDto[request.field];
		nextDrafts[request.field] = formatCostCentsForInput(
			serverDto[request.field],
		);
		nextSaving[request.field] = false;
		delete nextSaveErrors[request.field];
		delete nextFailedSaves[request.field];
	}

	return {
		...state,
		saved: nextSaved,
		drafts: nextDrafts,
		saving: nextSaving,
		saveErrors: nextSaveErrors,
		failedSaves: nextFailedSaves,
		sellerFeeCents: isLatestOverall
			? serverDto.sellerFeeCents
			: state.sellerFeeCents,
		unitTotalCostCents: isLatestOverall
			? serverDto.unitTotalCostCents
			: state.unitTotalCostCents,
		cogsMissing: isLatestOverall ? serverDto.cogsMissing : state.cogsMissing,
	};
}

export function applyCostSaveError(
	state: CostRowState,
	request: EnqueuedCostSave,
	errorMessage: string,
): CostRowState {
	const isLatestForField = request.fieldSeq === state.editSeq[request.field];
	if (!isLatestForField) {
		return state;
	}
	return {
		...state,
		saving: {
			...state.saving,
			[request.field]: false,
		},
		saveErrors: {
			...state.saveErrors,
			[request.field]: errorMessage,
		},
		failedSaves: {
			...state.failedSaves,
			[request.field]: request,
		},
	};
}

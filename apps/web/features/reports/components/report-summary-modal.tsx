"use client";

import { EditIcon, TrashIcon } from "@assistra/icons";
import {
	formatCents,
	formatCostCentsForInput,
	formatCostInputOnBlur,
	parseCostInput,
	REPORT_MAX_FIXED_EXPENSES,
	type ReportFixedExpenseDto,
	type ReportStatus,
	reportFixedExpenseInputSchema,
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
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { toast } from "@workspace/ui/components/toast";
import { cn } from "@workspace/ui/lib/utils";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { type BadgeTone, StatusBadge } from "@/components/status-badge";
import { handleLiveMoneyChange } from "@/lib/money-input";
import { toReportSummaryMutationError } from "../errors";
import {
	formatReportDateRange,
	formatReportMetricCell,
	formatSignedCents,
} from "../format";
import {
	useCreateReportFixedExpenseMutation,
	useDeleteReportFixedExpenseMutation,
	usePatchReportSummaryInputsMutation,
	useReportSummaryQuery,
	useUpdateReportFixedExpenseMutation,
} from "../hooks";
import { REPORT_CHANNEL_LABELS, REPORT_STATUS_LABELS } from "../labels";
import { ReportCostCellInput } from "./report-cost-cell-input";
import { ReportExportDropdown } from "./report-export-dropdown";

const CHANNEL_TONES: Record<SalesChannel, BadgeTone> = {
	AMAZON: "warning",
	SHOPIFY: "success",
	WALMART: "info",
};

const REPORT_STATUS_TONES: Record<ReportStatus, BadgeTone> = {
	DRAFT: "neutral",
	DONE: "success",
};

const FIXED_STRIPE_STYLE = {
	backgroundColor: "var(--muted)",
	backgroundImage:
		"repeating-linear-gradient(-45deg, color-mix(in oklab, var(--foreground) 32%, transparent) 0 2px, transparent 2px 5px)",
} as const;

interface ReportSummaryModalReport {
	id: string;
	name: string;
	salesChannel: SalesChannel;
	dateFrom: string;
	dateTo: string;
	status: ReportStatus;
}

interface ReportSummaryModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	mode: "edit" | "view";
	workspaceId: string;
	report: ReportSummaryModalReport;
	onFailedInputChange?: (hasFailed: boolean) => void;
}

type InputFieldKey = "canadaProfitsCents" | "reimbursementsInputCents";

export function ReportSummaryModal({
	open,
	onOpenChange,
	mode,
	workspaceId,
	report,
	onFailedInputChange,
}: ReportSummaryModalProps) {
	const isEdit = mode === "edit";
	const isDone = report.status === "DONE";

	const {
		data: summary,
		isLoading,
		isError,
		refetch,
	} = useReportSummaryQuery(workspaceId, report.id, {
		enabled: open && Boolean(workspaceId && report.id),
	});

	const createExpenseMutation = useCreateReportFixedExpenseMutation(
		workspaceId,
		report.id,
	);
	const updateExpenseMutation = useUpdateReportFixedExpenseMutation(
		workspaceId,
		report.id,
	);
	const deleteExpenseMutation = useDeleteReportFixedExpenseMutation(
		workspaceId,
		report.id,
	);
	const patchInputsMutation = usePatchReportSummaryInputsMutation(
		workspaceId,
		report.id,
	);

	// Inline add fixed expense form state (edit mode only)
	const addNameInputRef = useRef<HTMLInputElement | null>(null);
	const [addName, setAddName] = useState("");
	const [addAmount, setAddAmount] = useState("");
	const [addFormError, setAddFormError] = useState<string | null>(null);

	// Inline row edit state (edit mode only)
	const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
	const [editName, setEditName] = useState("");
	const [editAmount, setEditAmount] = useState("");
	const [editRowError, setEditRowError] = useState<string | null>(null);
	const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(
		null,
	);

	// Summary input drafts (Canada profits & Reimbursements)
	const [inputDrafts, setInputDrafts] = useState<Record<InputFieldKey, string>>(
		{
			canadaProfitsCents: "0.00",
			reimbursementsInputCents: "0.00",
		},
	);
	const [inputDirty, setInputDirty] = useState<Record<InputFieldKey, boolean>>({
		canadaProfitsCents: false,
		reimbursementsInputCents: false,
	});
	const [inputErrors, setInputErrors] = useState<
		Partial<Record<InputFieldKey, string>>
	>({});
	const [inputSaving, setInputSaving] = useState<
		Record<InputFieldKey, boolean>
	>({
		canadaProfitsCents: false,
		reimbursementsInputCents: false,
	});
	const [inputSavedStatus, setInputSavedStatus] = useState<
		Partial<Record<InputFieldKey, "saved" | "failed">>
	>({});
	const [liveAnnouncement, setLiveAnnouncement] = useState("");
	const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
	const [showFixedItems, setShowFixedItems] = useState(false);

	// Sync server values into non-dirty summary inputs
	useEffect(() => {
		if (!summary) return;
		setInputDrafts((prev) => ({
			canadaProfitsCents: inputDirty.canadaProfitsCents
				? prev.canadaProfitsCents
				: formatCostCentsForInput(summary.canadaProfitsCents),
			reimbursementsInputCents: inputDirty.reimbursementsInputCents
				? prev.reimbursementsInputCents
				: formatCostCentsForInput(summary.reimbursementsInputCents),
		}));
	}, [
		summary,
		inputDirty.canadaProfitsCents,
		inputDirty.reimbursementsInputCents,
	]);

	useEffect(() => {
		const hasFailed =
			inputSavedStatus.canadaProfitsCents === "failed" ||
			inputSavedStatus.reimbursementsInputCents === "failed";
		onFailedInputChange?.(hasFailed);
	}, [inputSavedStatus, onFailedInputChange]);

	// Reset transient form state when closing
	useEffect(() => {
		if (open) return;
		setAddName("");
		setAddAmount("");
		setAddFormError(null);
		setEditingExpenseId(null);
		setEditName("");
		setEditAmount("");
		setEditRowError(null);
		setInputDirty({
			canadaProfitsCents: false,
			reimbursementsInputCents: false,
		});
		setInputErrors({});
		setInputSavedStatus({});
		setConfirmDiscardOpen(false);
		setShowFixedItems(false);
	}, [open]);

	const fixedExpenses = summary?.fixedExpenses ?? [];
	const atExpenseLimit = fixedExpenses.length >= REPORT_MAX_FIXED_EXPENSES;

	const hasUncommittedChanges =
		isEdit &&
		(addName.trim().length > 0 ||
			addAmount.trim().length > 0 ||
			editingExpenseId !== null ||
			inputDirty.canadaProfitsCents ||
			inputDirty.reimbursementsInputCents ||
			Boolean(inputErrors.canadaProfitsCents) ||
			Boolean(inputErrors.reimbursementsInputCents));

	const handleDialogOpenChange = (nextOpen: boolean) => {
		if (!nextOpen && hasUncommittedChanges) {
			setConfirmDiscardOpen(true);
			return;
		}
		onOpenChange(nextOpen);
	};

	const handleAddExpenseSubmit = async (event: FormEvent) => {
		event.preventDefault();
		if (!isEdit || atExpenseLimit) return;
		setAddFormError(null);

		let amountCents: number;
		try {
			amountCents = parseCostInput(addAmount);
		} catch (err) {
			setAddFormError(
				err instanceof RangeError
					? "Amount is too large. Enter an amount like 12.50"
					: "Enter an amount like 12.50",
			);
			return;
		}

		const parsed = reportFixedExpenseInputSchema.safeParse({
			name: addName,
			amount: amountCents,
		});
		if (!parsed.success) {
			setAddFormError(
				"Enter a fixed cost name (1 to 100 characters) and a valid amount.",
			);
			return;
		}

		try {
			await createExpenseMutation.mutateAsync(parsed.data);
			setAddName("");
			setAddAmount("");
			setLiveAnnouncement("Fixed cost added");
			addNameInputRef.current?.focus();
		} catch (err) {
			const message = toReportSummaryMutationError(err, { isDone });
			setAddFormError(message);
			setLiveAnnouncement("Error adding fixed cost");
			toast.add({ title: message, type: "error" });
		}
	};

	const startEditingExpense = (expense: ReportFixedExpenseDto) => {
		setEditingExpenseId(expense.id);
		setEditName(expense.name);
		setEditAmount(formatCostCentsForInput(expense.amountCents));
		setEditRowError(null);
	};

	const cancelEditingExpense = () => {
		setEditingExpenseId(null);
		setEditName("");
		setEditAmount("");
		setEditRowError(null);
	};

	const handleSaveEditedExpense = async (expenseId: string) => {
		setEditRowError(null);
		let amountCents: number;
		try {
			amountCents = parseCostInput(editAmount);
		} catch (err) {
			setEditRowError(
				err instanceof RangeError
					? "Amount is too large. Enter an amount like 12.50"
					: "Enter an amount like 12.50",
			);
			return;
		}

		const parsed = reportFixedExpenseInputSchema.safeParse({
			name: editName,
			amount: amountCents,
		});
		if (!parsed.success) {
			setEditRowError(
				"Enter a fixed cost name (1 to 100 characters) and a valid amount.",
			);
			return;
		}

		try {
			await updateExpenseMutation.mutateAsync({
				expenseId,
				input: parsed.data,
			});
			setEditingExpenseId(null);
			setLiveAnnouncement("Fixed cost updated");
		} catch (err) {
			const message = toReportSummaryMutationError(err, { isDone });
			setEditRowError(message);
			setLiveAnnouncement("Error updating fixed cost");
			toast.add({ title: message, type: "error" });
		}
	};

	const handleDeleteExpense = async (expenseId: string) => {
		setDeletingExpenseId(expenseId);
		try {
			await deleteExpenseMutation.mutateAsync(expenseId);
			if (editingExpenseId === expenseId) {
				cancelEditingExpense();
			}
			setLiveAnnouncement("Fixed cost deleted");
		} catch (err) {
			const message = toReportSummaryMutationError(err, { isDone });
			setLiveAnnouncement("Error deleting fixed cost");
			toast.add({ title: message, type: "error" });
		} finally {
			setDeletingExpenseId(null);
		}
	};

	const handleSummaryInputChange = (field: InputFieldKey, nextVal: string) => {
		setInputDrafts((prev) => ({ ...prev, [field]: nextVal }));
		setInputDirty((prev) => ({ ...prev, [field]: true }));
		setInputErrors((prev) => {
			const next = { ...prev };
			delete next[field];
			return next;
		});
		setInputSavedStatus((prev) => {
			const next = { ...prev };
			delete next[field];
			return next;
		});
	};

	const handleSummaryInputRevert = (field: InputFieldKey) => {
		const savedCents = summary?.[field] ?? 0;
		setInputDrafts((prev) => ({
			...prev,
			[field]: formatCostCentsForInput(savedCents),
		}));
		setInputDirty((prev) => ({ ...prev, [field]: false }));
		setInputErrors((prev) => {
			const next = { ...prev };
			delete next[field];
			return next;
		});
		setInputSavedStatus((prev) => {
			const next = { ...prev };
			delete next[field];
			return next;
		});
	};

	const handleSummaryInputCommit = async (
		field: InputFieldKey,
		cents: number,
	) => {
		setInputSaving((prev) => ({ ...prev, [field]: true }));
		setInputErrors((prev) => {
			const next = { ...prev };
			delete next[field];
			return next;
		});
		setLiveAnnouncement("Saving...");

		try {
			await patchInputsMutation.mutateAsync(
				field === "canadaProfitsCents"
					? { canadaProfitsCents: cents }
					: { reimbursementsInputCents: cents },
			);
			setInputDirty((prev) => ({ ...prev, [field]: false }));
			setInputDrafts((prev) => ({
				...prev,
				[field]: formatCostCentsForInput(cents),
			}));
			setInputSavedStatus((prev) => ({ ...prev, [field]: "saved" }));
			setLiveAnnouncement("Saved");
		} catch (err) {
			const message = toReportSummaryMutationError(err, { isDone });
			// Keep typed draft value intact on failure
			setInputErrors((prev) => ({ ...prev, [field]: message }));
			setInputSavedStatus((prev) => ({ ...prev, [field]: "failed" }));
			setLiveAnnouncement("Error saving");
			toast.add({ title: message, type: "error" });
		} finally {
			setInputSaving((prev) => ({ ...prev, [field]: false }));
		}
	};

	const totalSalesFmt = formatReportMetricCell(
		summary?.totals ?? null,
		"totalSales",
	);
	const reimbursementsFmt = formatReportMetricCell(
		summary?.totals ?? null,
		"reimbursements",
	);
	const totalIncomeFmt = formatReportMetricCell(
		summary?.totals ?? null,
		"totalIncome",
	);
	const totalCostFmt = formatReportMetricCell(
		summary?.totals ?? null,
		"totalCost",
	);
	const fixedExpensesFmt = formatReportMetricCell(
		summary?.totals ?? null,
		"fixedExpenses",
	);
	const operatingExpenseFmt = formatReportMetricCell(
		summary?.totals ?? null,
		"operatingExpense",
	);
	const netProfitFmt = formatReportMetricCell(
		summary?.totals ?? null,
		"netProfit",
	);
	const netProfitPctFmt = formatReportMetricCell(
		summary?.totals ?? null,
		"netProfitPercent",
	);

	const costCents = Math.max(0, summary?.totals.totalCost ?? 0);
	const fixedCents = Math.max(0, summary?.totals.fixedExpenses ?? 0);
	const profitCents = Math.max(0, summary?.totals.netProfit ?? 0);
	const allocationDenom = costCents + fixedCents + profitCents;
	const costSharePct =
		allocationDenom > 0 ? (costCents / allocationDenom) * 100 : 0;
	const fixedSharePct =
		allocationDenom > 0 ? (fixedCents / allocationDenom) * 100 : 0;
	const profitSharePct =
		allocationDenom > 0 ? (profitCents / allocationDenom) * 100 : 0;

	return (
		<>
			<Dialog open={open} onOpenChange={handleDialogOpenChange}>
				<DialogContent
					className={cn(
						"flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0",
						isEdit ? "sm:max-w-4xl" : "sm:max-w-2xl",
					)}
				>
					<div className="sr-only" aria-live="polite" aria-atomic="true">
						{liveAnnouncement}
					</div>

					<DialogHeader className="shrink-0 border-b border-border px-7 py-4">
						<div className="flex flex-wrap items-center gap-2">
							<DialogTitle>
								{isEdit ? "Add Fixed Costs" : report.name}
							</DialogTitle>
							{!isEdit ? (
								<>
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
								</>
							) : null}
						</div>
						<DialogDescription>
							{isEdit
								? "Add fixed expenses and adjustments to see the live profit breakdown"
								: formatReportDateRange(report.dateFrom, report.dateTo)}
						</DialogDescription>
					</DialogHeader>

					<div className="min-h-0 flex-1 overflow-y-auto">
						{isLoading ? (
							isEdit ? (
								<div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
									<div className="p-6">
										<Skeleton className="h-64 w-full rounded-lg" />
									</div>
									<div className="p-6">
										<Skeleton className="h-64 w-full rounded-lg" />
									</div>
								</div>
							) : (
								<div className="flex flex-col gap-4 p-6">
									<Skeleton className="h-16 w-48 rounded-lg" />
									<Skeleton className="h-8 w-full rounded-lg" />
									<Skeleton className="h-56 w-full rounded-lg" />
								</div>
							)
						) : isError ? (
							<div className="flex items-center justify-between p-6 text-sm">
								<span className="text-muted-foreground">
									Unable to load report summary.
								</span>
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => void refetch()}
								>
									Retry
								</Button>
							</div>
						) : !isEdit ? (
							<div className="flex flex-col gap-6 px-7 py-6">
								{/* Net Profit Hero */}
								<div className="flex items-baseline justify-between gap-4">
									<div className="flex flex-col gap-0.5">
										<span className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
											Net Profit
										</span>
										<span
											className={cn(
												"text-2xl font-semibold tracking-tight tabular-nums",
												netProfitFmt.isNegative
													? "text-destructive"
													: "text-primary",
											)}
										>
											{netProfitFmt.text}
										</span>
									</div>
									<span
										className={cn(
											"text-xs tabular-nums",
											netProfitPctFmt.isNegative
												? "text-destructive"
												: "text-muted-foreground",
										)}
									>
										<span className="font-medium text-foreground">
											{netProfitPctFmt.text}
										</span>{" "}
										margin
									</span>
								</div>

								{/* Where your income went */}
								{(summary?.totals.totalIncome ?? 0) > 0 &&
								allocationDenom > 0 ? (
									<div className="flex flex-col gap-2">
										<p className="text-xs text-muted-foreground">
											Where your{" "}
											<span className="font-medium text-foreground tabular-nums">
												{totalIncomeFmt.text}
											</span>{" "}
											of income went
										</p>
										<div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
											{costSharePct > 0 ? (
												<div
													style={{ width: `${costSharePct}%` }}
													className="h-full bg-foreground/80"
													title={`Cost ${costSharePct.toFixed(1)}%`}
												/>
											) : null}
											{fixedSharePct > 0 ? (
												<div
													style={{
														width: `${fixedSharePct}%`,
														...FIXED_STRIPE_STYLE,
													}}
													className="h-full"
													title={`Fixed ${fixedSharePct.toFixed(1)}%`}
												/>
											) : null}
											{profitSharePct > 0 ? (
												<div
													style={{ width: `${profitSharePct}%` }}
													className="h-full bg-primary"
													title={`Profit ${profitSharePct.toFixed(1)}%`}
												/>
											) : null}
										</div>
										<div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground tabular-nums">
											<span className="inline-flex items-center gap-1.5">
												<span className="size-2 rounded-[2px] bg-foreground/80" />
												<span>Cost {costSharePct.toFixed(1)}%</span>
											</span>
											<span className="inline-flex items-center gap-1.5">
												<span
													className="size-2 rounded-[2px]"
													style={FIXED_STRIPE_STYLE}
												/>
												<span>Fixed {fixedSharePct.toFixed(1)}%</span>
											</span>
											<span className="inline-flex items-center gap-1.5">
												<span className="size-2 rounded-[2px] bg-primary" />
												<span>Profit {profitSharePct.toFixed(1)}%</span>
											</span>
										</div>
									</div>
								) : null}

								{/* P&L Ledger */}
								<dl className="flex flex-col divide-y divide-border text-sm">
									<div className="flex items-center justify-between gap-4 py-2.5">
										<dt className="text-muted-foreground">Total sales</dt>
										<dd
											className={cn(
												"tabular-nums",
												totalSalesFmt.isNegative
													? "text-destructive"
													: "text-foreground",
											)}
										>
											{totalSalesFmt.text}
										</dd>
									</div>

									<div className="flex items-center justify-between gap-4 py-2.5">
										<dt className="text-muted-foreground">Reimbursements</dt>
										<dd
											className={cn(
												"tabular-nums",
												reimbursementsFmt.isNegative
													? "text-destructive"
													: "text-foreground",
											)}
										>
											{reimbursementsFmt.text}
										</dd>
									</div>

									<div className="flex items-center justify-between gap-4 py-2.5">
										<dt className="font-medium text-foreground">
											Total income
										</dt>
										<dd
											className={cn(
												"font-medium tabular-nums",
												totalIncomeFmt.isNegative
													? "text-destructive"
													: "text-foreground",
											)}
										>
											{totalIncomeFmt.text}
										</dd>
									</div>

									<div className="flex items-center justify-between gap-4 py-2.5">
										<dt className="inline-flex items-center gap-2.5 text-muted-foreground">
											<span className="size-2 shrink-0 rounded-[2px] bg-foreground/80" />
											<span>Total cost</span>
										</dt>
										<dd
											className={cn(
												"tabular-nums",
												(summary?.totals.totalCost ?? 0) > 0 ||
													totalCostFmt.isNegative
													? "text-foreground"
													: "text-muted-foreground",
											)}
										>
											{(summary?.totals.totalCost ?? 0) > 0
												? `-${totalCostFmt.text}`
												: totalCostFmt.text}
										</dd>
									</div>

									<div className="flex flex-col py-2.5">
										<div className="flex items-center justify-between gap-4">
											<dt className="inline-flex items-center gap-2.5 text-muted-foreground">
												<span
													className="size-2 shrink-0 rounded-[2px]"
													style={FIXED_STRIPE_STYLE}
												/>
												<span>Fixed expenses</span>
												{fixedExpenses.length > 0 ? (
													<button
														type="button"
														onClick={() => setShowFixedItems((prev) => !prev)}
														className="text-xs text-primary hover:underline"
													>
														({fixedExpenses.length}{" "}
														{showFixedItems ? "hide" : "show"})
													</button>
												) : null}
											</dt>
											<dd
												className={cn(
													"tabular-nums",
													(summary?.totals.fixedExpenses ?? 0) > 0 ||
														fixedExpensesFmt.isNegative
														? "text-foreground"
														: "text-muted-foreground",
												)}
											>
												{(summary?.totals.fixedExpenses ?? 0) > 0
													? `-${fixedExpensesFmt.text}`
													: fixedExpensesFmt.text}
											</dd>
										</div>
										{showFixedItems && fixedExpenses.length > 0 ? (
											<ul className="mt-2 flex flex-col gap-1.5 border-l border-border pl-4 text-xs text-muted-foreground">
												{fixedExpenses.map((exp) => (
													<li
														key={exp.id}
														className="flex items-center justify-between gap-2"
													>
														<span className="truncate">{exp.name}</span>
														<span className="shrink-0 tabular-nums">
															{formatCents(exp.amountCents)}
														</span>
													</li>
												))}
											</ul>
										) : null}
									</div>

									<div className="flex items-center justify-between gap-4 py-2.5">
										<dt className="font-medium text-foreground">
											Operating expense
										</dt>
										<dd
											className={cn(
												"font-medium tabular-nums",
												(summary?.totals.operatingExpense ?? 0) > 0 ||
													operatingExpenseFmt.isNegative
													? "text-destructive"
													: "text-muted-foreground",
											)}
										>
											{(summary?.totals.operatingExpense ?? 0) > 0
												? `-${operatingExpenseFmt.text}`
												: operatingExpenseFmt.text}
										</dd>
									</div>

									<div className="pt-3">
										<div className="flex items-center justify-between gap-4 rounded-xl bg-primary/10 px-3.5 py-2.5">
											<dt className="inline-flex items-center gap-2.5 font-medium text-primary">
												<span className="size-2 shrink-0 rounded-[2px] bg-primary" />
												<span>Net profit</span>
											</dt>
											<dd
												className={cn(
													"font-medium tabular-nums",
													netProfitFmt.isNegative
														? "text-destructive"
														: "text-primary",
												)}
											>
												{netProfitFmt.text}
											</dd>
										</div>
									</div>
								</dl>
							</div>
						) : (
							<div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
								{/* Left column: Fixed expenses */}
								<div className="flex flex-col gap-4 p-6">
									<div className="flex items-center justify-between">
										<h3 className="text-sm font-semibold text-foreground">
											Fixed expenses
										</h3>
										<span className="text-xs text-muted-foreground tabular-nums">
											{fixedExpenses.length} / {REPORT_MAX_FIXED_EXPENSES}
										</span>
									</div>

									{isEdit && atExpenseLimit ? (
										<Alert variant="warning">
											<AlertDescription className="text-foreground">
												Maximum of {REPORT_MAX_FIXED_EXPENSES} fixed expenses
												per report reached. Delete an existing item to add
												another.
											</AlertDescription>
										</Alert>
									) : null}

									{isEdit ? (
										<form
											onSubmit={(e) => void handleAddExpenseSubmit(e)}
											className="flex flex-col gap-2 border-b border-border pb-4"
										>
											<div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_104px_auto] sm:items-end">
												<div className="flex flex-col gap-1">
													<Label
														htmlFor="fixed-expense-name"
														className="text-xs text-muted-foreground"
													>
														Expense name
													</Label>
													<Input
														ref={addNameInputRef}
														id="fixed-expense-name"
														type="text"
														maxLength={100}
														placeholder="e.g. Warehouse rent"
														value={addName}
														disabled={
															atExpenseLimit || createExpenseMutation.isPending
														}
														onChange={(e) => {
															setAddName(e.target.value);
															setAddFormError(null);
														}}
														className="h-8 text-xs"
													/>
												</div>
												<div className="flex flex-col gap-1">
													<Label
														htmlFor="fixed-expense-amount"
														className="text-xs text-muted-foreground"
													>
														Amount ($)
													</Label>
													<Input
														id="fixed-expense-amount"
														type="text"
														inputMode="decimal"
														placeholder="0.00"
														value={addAmount}
														disabled={
															atExpenseLimit || createExpenseMutation.isPending
														}
														onChange={(e) => {
															handleLiveMoneyChange(e, (formatted) => {
																setAddAmount(formatted);
																setAddFormError(null);
															});
														}}
														onBlur={() => {
															const formatted =
																formatCostInputOnBlur(addAmount);
															if (formatted !== null) {
																setAddAmount(formatted);
															}
														}}
														className="h-8 text-right text-xs tabular-nums"
													/>
												</div>
												<Button
													type="submit"
													size="sm"
													disabled={
														atExpenseLimit || createExpenseMutation.isPending
													}
													className="h-8"
												>
													{createExpenseMutation.isPending
														? "Adding..."
														: "Add"}
												</Button>
											</div>
											{addFormError ? (
												<p role="alert" className="text-xs text-destructive">
													{addFormError}
												</p>
											) : null}
										</form>
									) : null}

									<div className="flex max-h-72 flex-col divide-y divide-border overflow-y-auto">
										{fixedExpenses.length === 0 ? (
											<p className="py-8 text-center text-xs text-muted-foreground">
												No fixed expenses added
											</p>
										) : (
											fixedExpenses.map((expense) => {
												if (isEdit && editingExpenseId === expense.id) {
													return (
														<div
															key={expense.id}
															className="flex flex-col gap-2 py-2.5"
														>
															<div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_104px]">
																<Input
																	type="text"
																	maxLength={100}
																	aria-label={`Edit name for ${expense.name}`}
																	value={editName}
																	disabled={updateExpenseMutation.isPending}
																	onChange={(e) => {
																		setEditName(e.target.value);
																		setEditRowError(null);
																	}}
																	className="h-8 text-xs"
																/>
																<Input
																	type="text"
																	inputMode="decimal"
																	aria-label={`Edit amount for ${expense.name}`}
																	value={editAmount}
																	disabled={updateExpenseMutation.isPending}
																	onChange={(e) => {
																		handleLiveMoneyChange(e, (formatted) => {
																			setEditAmount(formatted);
																			setEditRowError(null);
																		});
																	}}
																	onBlur={() => {
																		const formatted =
																			formatCostInputOnBlur(editAmount);
																		if (formatted !== null) {
																			setEditAmount(formatted);
																		}
																	}}
																	className="h-8 text-right text-xs tabular-nums"
																/>
															</div>
															{editRowError ? (
																<p
																	role="alert"
																	className="text-xs text-destructive"
																>
																	{editRowError}
																</p>
															) : null}
															<div className="flex justify-end gap-1.5">
																<Button
																	type="button"
																	variant="ghost"
																	size="xs"
																	disabled={updateExpenseMutation.isPending}
																	onClick={cancelEditingExpense}
																>
																	Cancel
																</Button>
																<Button
																	type="button"
																	size="xs"
																	disabled={updateExpenseMutation.isPending}
																	onClick={() =>
																		void handleSaveEditedExpense(expense.id)
																	}
																>
																	{updateExpenseMutation.isPending
																		? "Saving..."
																		: "Save"}
																</Button>
															</div>
														</div>
													);
												}

												return (
													<div
														key={expense.id}
														className="flex items-center justify-between gap-2 py-2.5 text-sm transition-colors hover:bg-muted/20"
													>
														<span className="min-w-0 truncate text-foreground">
															{expense.name}
														</span>
														<div className="flex shrink-0 items-center gap-1.5">
															<span className="font-medium text-foreground tabular-nums">
																{formatCents(expense.amountCents)}
															</span>
															{isEdit ? (
																<>
																	<Button
																		type="button"
																		variant="ghost"
																		size="icon"
																		aria-label={`Edit fixed expense ${expense.name}`}
																		className="size-7 text-muted-foreground hover:text-foreground"
																		onClick={() => startEditingExpense(expense)}
																	>
																		<EditIcon className="size-3.5" />
																	</Button>
																	<Button
																		type="button"
																		variant="ghost"
																		size="icon"
																		aria-label={`Delete fixed expense ${expense.name}`}
																		disabled={deletingExpenseId === expense.id}
																		className="size-7 text-muted-foreground hover:text-destructive"
																		onClick={() =>
																			void handleDeleteExpense(expense.id)
																		}
																	>
																		<TrashIcon className="size-3.5" />
																	</Button>
																</>
															) : null}
														</div>
													</div>
												);
											})
										)}
									</div>
								</div>

								{/* Right column: Profit summary breakdown */}
								<div className="flex flex-col gap-5 p-6">
									{/* Net Profit Hero */}
									<div className="flex items-baseline justify-between gap-4">
										<div className="flex flex-col gap-0.5">
											<span className="text-xs font-medium text-muted-foreground">
												Net Profit
											</span>
											<span
												className={cn(
													"text-2xl font-semibold tracking-tight tabular-nums",
													netProfitFmt.isNegative
														? "text-destructive"
														: "text-foreground",
												)}
											>
												{netProfitFmt.text}
											</span>
										</div>
										<span
											className={cn(
												"text-sm font-medium tabular-nums",
												netProfitPctFmt.isNegative
													? "text-destructive"
													: "text-primary",
											)}
										>
											{netProfitPctFmt.text} margin
										</span>
									</div>

									{/* Adjustments */}
									<div className="flex flex-col gap-2.5">
										<div className="flex items-center gap-3">
											<h3 className="shrink-0 text-xs font-medium text-muted-foreground">
												Adjustments
											</h3>
											<div className="h-px flex-1 bg-border" />
										</div>
										<div className="flex items-start justify-between gap-3 text-sm">
											<span className="pt-1 text-foreground">
												Canada profits
											</span>
											<div className="flex flex-col items-end gap-0.5">
												{isEdit ? (
													<>
														<ReportCostCellInput
															value={inputDrafts.canadaProfitsCents}
															savedCents={summary?.canadaProfitsCents ?? 0}
															ariaLabel="Add Canada profits"
															rowIndex={0}
															field="cogs"
															isSaving={inputSaving.canadaProfitsCents}
															errorMessage={inputErrors.canadaProfitsCents}
															onChange={(val) =>
																handleSummaryInputChange(
																	"canadaProfitsCents",
																	val,
																)
															}
															onCommit={(cents) =>
																void handleSummaryInputCommit(
																	"canadaProfitsCents",
																	cents,
																)
															}
															onRevert={() =>
																handleSummaryInputRevert("canadaProfitsCents")
															}
															onValidationError={(msg) =>
																setInputErrors((prev) => ({
																	...prev,
																	canadaProfitsCents: msg,
																}))
															}
														/>
														{inputSaving.canadaProfitsCents ? (
															<span className="text-[11px] text-muted-foreground">
																Saving...
															</span>
														) : inputSavedStatus.canadaProfitsCents ===
															"saved" ? (
															<span className="text-[11px] text-muted-foreground">
																Saved
															</span>
														) : null}
													</>
												) : (
													<span className="font-medium text-foreground tabular-nums">
														{
															formatSignedCents(
																summary?.canadaProfitsCents ?? 0,
															).text
														}
													</span>
												)}
											</div>
										</div>

										<div className="flex items-start justify-between gap-3 text-sm">
											<span className="pt-1 text-foreground">
												Reimbursements
											</span>
											<div className="flex flex-col items-end gap-0.5">
												{isEdit ? (
													<>
														<ReportCostCellInput
															value={inputDrafts.reimbursementsInputCents}
															savedCents={
																summary?.reimbursementsInputCents ?? 0
															}
															ariaLabel="Add Reimbursements"
															rowIndex={1}
															field="cogs"
															isSaving={inputSaving.reimbursementsInputCents}
															errorMessage={
																inputErrors.reimbursementsInputCents
															}
															onChange={(val) =>
																handleSummaryInputChange(
																	"reimbursementsInputCents",
																	val,
																)
															}
															onCommit={(cents) =>
																void handleSummaryInputCommit(
																	"reimbursementsInputCents",
																	cents,
																)
															}
															onRevert={() =>
																handleSummaryInputRevert(
																	"reimbursementsInputCents",
																)
															}
															onValidationError={(msg) =>
																setInputErrors((prev) => ({
																	...prev,
																	reimbursementsInputCents: msg,
																}))
															}
														/>
														{inputSaving.reimbursementsInputCents ? (
															<span className="text-[11px] text-muted-foreground">
																Saving...
															</span>
														) : inputSavedStatus.reimbursementsInputCents ===
															"saved" ? (
															<span className="text-[11px] text-muted-foreground">
																Saved
															</span>
														) : null}
													</>
												) : (
													<span className="font-medium text-foreground tabular-nums">
														{
															formatSignedCents(
																summary?.reimbursementsInputCents ?? 0,
															).text
														}
													</span>
												)}
											</div>
										</div>
									</div>

									{/* Income */}
									<div className="flex flex-col gap-2">
										<div className="flex items-center gap-3">
											<h3 className="shrink-0 text-xs font-medium text-muted-foreground">
												Income
											</h3>
											<div className="h-px flex-1 bg-border" />
										</div>
										<dl className="flex flex-col gap-2 text-sm">
											<div className="flex items-center justify-between gap-3">
												<dt className="text-muted-foreground">Total Sales</dt>
												<dd
													className={cn(
														"tabular-nums",
														totalSalesFmt.isNegative
															? "text-destructive"
															: "text-foreground",
													)}
												>
													{totalSalesFmt.text}
												</dd>
											</div>

											<div className="flex items-center justify-between gap-3">
												<dt className="text-muted-foreground">
													Reimbursements
												</dt>
												<dd
													className={cn(
														"tabular-nums",
														reimbursementsFmt.isNegative
															? "text-destructive"
															: "text-foreground",
													)}
												>
													{reimbursementsFmt.text}
												</dd>
											</div>

											<div className="flex items-center justify-between gap-3 pt-0.5">
												<dt className="font-medium text-foreground">
													Total Income
												</dt>
												<dd
													className={cn(
														"font-semibold tabular-nums",
														totalIncomeFmt.isNegative
															? "text-destructive"
															: "text-foreground",
													)}
												>
													{totalIncomeFmt.text}
												</dd>
											</div>
										</dl>
									</div>

									{/* Deductions */}
									<div className="flex flex-col gap-2">
										<div className="flex items-center gap-3">
											<h3 className="shrink-0 text-xs font-medium text-muted-foreground">
												Deductions
											</h3>
											<div className="h-px flex-1 bg-border" />
										</div>
										<dl className="flex flex-col gap-2 text-sm">
											<div className="flex items-center justify-between gap-3">
												<dt className="text-muted-foreground">Total Cost</dt>
												<dd
													className={cn(
														"tabular-nums",
														(summary?.totals.totalCost ?? 0) > 0 ||
															totalCostFmt.isNegative
															? "text-destructive"
															: "text-muted-foreground",
													)}
												>
													{(summary?.totals.totalCost ?? 0) > 0
														? `-${totalCostFmt.text}`
														: totalCostFmt.text}
												</dd>
											</div>

											<div className="flex items-center justify-between gap-3">
												<dt className="text-muted-foreground">
													Fixed Expenses
												</dt>
												<dd
													className={cn(
														"tabular-nums",
														(summary?.totals.fixedExpenses ?? 0) > 0 ||
															fixedExpensesFmt.isNegative
															? "text-destructive"
															: "text-muted-foreground",
													)}
												>
													{(summary?.totals.fixedExpenses ?? 0) > 0
														? `-${fixedExpensesFmt.text}`
														: fixedExpensesFmt.text}
												</dd>
											</div>

											<div className="flex items-center justify-between gap-3 pt-0.5">
												<dt className="font-medium text-foreground">
													Operating Expense
												</dt>
												<dd
													className={cn(
														"font-semibold tabular-nums",
														(summary?.totals.operatingExpense ?? 0) > 0 ||
															operatingExpenseFmt.isNegative
															? "text-destructive"
															: "text-muted-foreground",
													)}
												>
													{(summary?.totals.operatingExpense ?? 0) > 0
														? `-${operatingExpenseFmt.text}`
														: operatingExpenseFmt.text}
												</dd>
											</div>
										</dl>
									</div>
								</div>
							</div>
						)}
					</div>
					{!isEdit ? (
						<div className="flex items-center justify-end gap-2 border-t border-border px-6 py-3">
							<ReportExportDropdown
								workspaceId={workspaceId}
								reportId={report.id}
								reportName={report.name}
								status={report.status}
							/>
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => onOpenChange(false)}
							>
								Close
							</Button>
						</div>
					) : null}
				</DialogContent>
			</Dialog>

			<AlertDialog
				open={confirmDiscardOpen}
				onOpenChange={setConfirmDiscardOpen}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
						<AlertDialogDescription>
							You have uncommitted edits in this dialog. Closing now will
							discard them.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Keep editing</AlertDialogCancel>
						<AlertDialogAction
							onClick={() => {
								setConfirmDiscardOpen(false);
								onOpenChange(false);
							}}
						>
							Discard
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

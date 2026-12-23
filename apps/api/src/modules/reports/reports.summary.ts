import {
	type CreateReportFixedExpenseInput,
	calculateReportTotals,
	type PatchReportSummaryInputsInput,
	REPORT_MAX_FIXED_EXPENSES,
	type ReportDto,
	type ReportFixedExpenseDto,
	type ReportImportStatus,
	type ReportStatus,
	type ReportSummaryDto,
	type SalesChannel,
	type UpdateReportFixedExpenseInput,
} from "@workspace/shared";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import { resolveWorkspaceCatalogAccess } from "../catalog/catalog-lookup";
import { computeReportCostTotalsTx, toSafeInt } from "./reports.costs";
import { toReportDto } from "./reports.service";

interface LockedReportRow {
	id: string;
	workspaceId: string;
	name: string;
	salesChannel: SalesChannel;
	dateFrom: Date;
	dateTo: Date;
	status: ReportStatus;
	canadaProfitsCents: number;
	reimbursementsInputCents: number;
	totalSalesCents: bigint | null;
	reimbursementsCents: bigint | null;
	totalIncomeCents: bigint | null;
	operatingExpenseCents: bigint | null;
	fixedExpensesCents: bigint | null;
	totalCostCents: bigint | null;
	netProfitCents: bigint | null;
	netProfitPercentHundredths: bigint | null;
	doneAt: Date | null;
	createdById: string;
	createdAt: Date;
	updatedAt: Date;
}

interface RawFixedExpenseRow {
	id: string;
	reportId: string;
	name: string;
	amountCents: number;
	createdAt: Date;
	updatedAt: Date;
}

function toFixedExpenseDto(row: RawFixedExpenseRow): ReportFixedExpenseDto {
	return {
		id: row.id,
		reportId: row.reportId,
		name: row.name,
		amountCents: row.amountCents,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

async function lockReportTx(
	tx: Prisma.TransactionClient,
	params: {
		workspaceId: string;
		reportId: string;
		lockMode: "FOR SHARE" | "FOR UPDATE";
	},
): Promise<LockedReportRow> {
	const lockSql =
		params.lockMode === "FOR UPDATE"
			? Prisma.sql`FOR UPDATE`
			: Prisma.sql`FOR SHARE`;

	const rows = await tx.$queryRaw<LockedReportRow[]>(
		Prisma.sql`
			SELECT
				"id",
				"workspaceId",
				"name",
				"salesChannel",
				"dateFrom",
				"dateTo",
				"status",
				"canadaProfitsCents",
				"reimbursementsInputCents",
				"totalSalesCents",
				"reimbursementsCents",
				"totalIncomeCents",
				"operatingExpenseCents",
				"fixedExpensesCents",
				"totalCostCents",
				"netProfitCents",
				"netProfitPercentHundredths",
				"doneAt",
				"createdById",
				"createdAt",
				"updatedAt"
			FROM "report"
			WHERE "id" = ${params.reportId}::uuid
				AND "workspaceId" = ${params.workspaceId}::uuid
			${lockSql}
		`,
	);

	const report = rows[0];
	if (!report) {
		throw new AppError(404, "Report not found");
	}
	return report;
}

async function getLatestImportStatusTx(
	tx: Prisma.TransactionClient | PrismaClient,
	reportId: string,
): Promise<{ id: string; status: ReportImportStatus } | null> {
	const rows = await tx.$queryRaw<
		Array<{ id: string; status: ReportImportStatus }>
	>(
		Prisma.sql`
			SELECT "id", "status"::text AS "status"
			FROM "report_import"
			WHERE "reportId" = ${reportId}::uuid
			ORDER BY "startedAt" DESC
			LIMIT 1
		`,
	);
	return rows[0] ?? null;
}

async function lockDraftCompletedReportTx(
	tx: Prisma.TransactionClient,
	params: {
		workspaceId: string;
		reportId: string;
		lockMode: "FOR SHARE" | "FOR UPDATE";
		doneConflictMessage: string;
	},
): Promise<{
	report: LockedReportRow;
	latestImport: { id: string; status: ReportImportStatus };
}> {
	const report = await lockReportTx(tx, {
		workspaceId: params.workspaceId,
		reportId: params.reportId,
		lockMode: params.lockMode,
	});
	if (report.status !== "DRAFT") {
		throw new AppError(409, params.doneConflictMessage, "CONFLICT");
	}

	const latestImport = await getLatestImportStatusTx(tx, report.id);
	if (latestImport?.status !== "COMPLETED") {
		throw new AppError(
			409,
			"Report can only be modified after the latest import completes",
			"CONFLICT",
		);
	}

	return { report, latestImport };
}

async function listFixedExpensesTx(
	tx: Prisma.TransactionClient | PrismaClient,
	params: { workspaceId: string; reportId: string },
): Promise<ReportFixedExpenseDto[]> {
	const rows = await tx.$queryRaw<RawFixedExpenseRow[]>(
		Prisma.sql`
			SELECT "id", "reportId", "name", "amountCents", "createdAt", "updatedAt"
			FROM "report_fixed_expense"
			WHERE "reportId" = ${params.reportId}::uuid
				AND "workspaceId" = ${params.workspaceId}::uuid
			ORDER BY "createdAt" ASC, "id" ASC
		`,
	);
	return rows.map(toFixedExpenseDto);
}

async function computeLiveSummaryTx(
	tx: Prisma.TransactionClient | PrismaClient,
	params: {
		workspaceId: string;
		report: Pick<
			LockedReportRow,
			"id" | "salesChannel" | "canadaProfitsCents" | "reimbursementsInputCents"
		>;
	},
): Promise<ReportSummaryDto> {
	const [salesRows, costSummary, fixedExpenses] = await Promise.all([
		tx.$queryRaw<Array<{ totalSales: string }>>(
			Prisma.sql`
				SELECT
					COALESCE(SUM(
						((r."priceCents"::numeric + CASE WHEN r."salesChannel" = 'WALMART' THEN r."incentiveCents"::numeric ELSE 0::numeric END) * r."quantity"::numeric - r."discountCents"::numeric)
						* CASE WHEN r."statusKey" IN ('cancelled', 'canceled') THEN -1::numeric ELSE 1::numeric END
					), 0)::numeric(38, 0)::text AS "totalSales"
				FROM "report_order_line" r
				WHERE r."reportId" = ${params.report.id}::uuid
					AND r."workspaceId" = ${params.workspaceId}::uuid
			`,
		),
		computeReportCostTotalsTx(tx, {
			workspaceId: params.workspaceId,
			reportId: params.report.id,
			salesChannel: params.report.salesChannel,
		}),
		listFixedExpensesTx(tx, {
			workspaceId: params.workspaceId,
			reportId: params.report.id,
		}),
	]);

	const totalSales = toSafeInt(salesRows[0]?.totalSales ?? "0");
	const totalCost = costSummary.totalCostCents;
	let fixedExpensesBig = 0n;
	for (const expense of fixedExpenses) {
		fixedExpensesBig += BigInt(expense.amountCents);
	}
	const fixedExpensesSum = toSafeInt(fixedExpensesBig);

	const computed = calculateReportTotals({
		totalSales,
		totalCost,
		canadaProfits: params.report.canadaProfitsCents,
		reimbursementsInput: params.report.reimbursementsInputCents,
		fixedExpenses: fixedExpensesSum,
	});

	return {
		totals: {
			totalSales,
			reimbursements: computed.reimbursements,
			totalIncome: computed.totalIncome,
			operatingExpense: computed.operatingExpense,
			fixedExpenses: fixedExpensesSum,
			totalCost,
			netProfit: computed.netProfit,
			netProfitPercent: computed.netProfitPercent,
		},
		canadaProfitsCents: params.report.canadaProfitsCents,
		reimbursementsInputCents: params.report.reimbursementsInputCents,
		fixedExpenses,
		doneAt: null,
	};
}

export async function listReportFixedExpenses(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<ReportFixedExpenseDto[]> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const report = await db.report.findFirst({
		where: { id: params.reportId, workspaceId: workspace.id },
		select: { id: true },
	});
	if (!report) {
		throw new AppError(404, "Report not found");
	}

	return listFixedExpensesTx(db, {
		workspaceId: workspace.id,
		reportId: params.reportId,
	});
}

export async function createReportFixedExpense(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		input: CreateReportFixedExpenseInput;
	},
): Promise<ReportFixedExpenseDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	return db.$transaction(async (tx) => {
		await lockDraftCompletedReportTx(tx, {
			workspaceId: workspace.id,
			reportId: params.reportId,
			lockMode: "FOR UPDATE",
			doneConflictMessage: "Fixed expenses can only be added on DRAFT reports",
		});

		const [countRow] = await tx.$queryRaw<Array<{ count: number }>>(
			Prisma.sql`
				SELECT COUNT(*)::int AS "count"
				FROM "report_fixed_expense"
				WHERE "reportId" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
			`,
		);
		if ((countRow?.count ?? 0) >= REPORT_MAX_FIXED_EXPENSES) {
			throw new AppError(
				400,
				`A report can have at most ${REPORT_MAX_FIXED_EXPENSES} fixed expenses`,
				"MAX_FIXED_EXPENSES",
			);
		}

		const [inserted] = await tx.$queryRaw<RawFixedExpenseRow[]>(
			Prisma.sql`
				INSERT INTO "report_fixed_expense" (
					"id",
					"reportId",
					"workspaceId",
					"name",
					"amountCents",
					"createdAt",
					"updatedAt"
				)
				VALUES (
					uuidv7(),
					${params.reportId}::uuid,
					${workspace.id}::uuid,
					${params.input.name},
					${params.input.amount},
					now(),
					now()
				)
				RETURNING "id", "reportId", "name", "amountCents", "createdAt", "updatedAt"
			`,
		);

		if (!inserted) {
			throw new AppError(500, "Failed to create fixed expense");
		}
		return toFixedExpenseDto(inserted);
	});
}

export async function updateReportFixedExpense(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		expenseId: string;
		input: UpdateReportFixedExpenseInput;
	},
): Promise<ReportFixedExpenseDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	return db.$transaction(async (tx) => {
		await lockDraftCompletedReportTx(tx, {
			workspaceId: workspace.id,
			reportId: params.reportId,
			lockMode: "FOR SHARE",
			doneConflictMessage: "Fixed expenses can only be edited on DRAFT reports",
		});

		const sets: Prisma.Sql[] = [];
		if (params.input.name !== undefined) {
			sets.push(Prisma.sql`"name" = ${params.input.name}`);
		}
		if (params.input.amount !== undefined) {
			sets.push(Prisma.sql`"amountCents" = ${params.input.amount}`);
		}
		sets.push(Prisma.sql`"updatedAt" = now()`);

		const [updated] = await tx.$queryRaw<RawFixedExpenseRow[]>(
			Prisma.sql`
				UPDATE "report_fixed_expense"
				SET ${Prisma.join(sets, ", ")}
				WHERE "id" = ${params.expenseId}::uuid
					AND "reportId" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				RETURNING "id", "reportId", "name", "amountCents", "createdAt", "updatedAt"
			`,
		);

		if (!updated) {
			throw new AppError(404, "Fixed expense not found");
		}
		return toFixedExpenseDto(updated);
	});
}

export async function deleteReportFixedExpense(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		expenseId: string;
	},
): Promise<void> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	await db.$transaction(async (tx) => {
		await lockDraftCompletedReportTx(tx, {
			workspaceId: workspace.id,
			reportId: params.reportId,
			lockMode: "FOR SHARE",
			doneConflictMessage:
				"Fixed expenses can only be deleted on DRAFT reports",
		});

		const deleted = await tx.$queryRaw<Array<{ id: string }>>(
			Prisma.sql`
				DELETE FROM "report_fixed_expense"
				WHERE "id" = ${params.expenseId}::uuid
					AND "reportId" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				RETURNING "id"
			`,
		);
		if (deleted.length === 0) {
			throw new AppError(404, "Fixed expense not found");
		}
	});
}

export async function patchReportSummaryInputs(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		input: PatchReportSummaryInputsInput;
	},
): Promise<ReportSummaryDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	const updated = await db.$transaction(async (tx) => {
		await lockDraftCompletedReportTx(tx, {
			workspaceId: workspace.id,
			reportId: params.reportId,
			lockMode: "FOR UPDATE",
			doneConflictMessage: "Summary inputs can only be edited on DRAFT reports",
		});

		const sets: Prisma.Sql[] = [];
		if (params.input.canadaProfitsCents !== undefined) {
			sets.push(
				Prisma.sql`"canadaProfitsCents" = ${params.input.canadaProfitsCents}`,
			);
		}
		if (params.input.reimbursementsInputCents !== undefined) {
			sets.push(
				Prisma.sql`"reimbursementsInputCents" = ${params.input.reimbursementsInputCents}`,
			);
		}
		sets.push(Prisma.sql`"updatedAt" = now()`);

		const [updatedRow] = await tx.$queryRaw<LockedReportRow[]>(
			Prisma.sql`
				UPDATE "report"
				SET ${Prisma.join(sets, ", ")}
				WHERE "id" = ${params.reportId}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				RETURNING
					"id",
					"workspaceId",
					"name",
					"salesChannel",
					"dateFrom",
					"dateTo",
					"status",
					"canadaProfitsCents",
					"reimbursementsInputCents",
					"totalSalesCents",
					"reimbursementsCents",
					"totalIncomeCents",
					"operatingExpenseCents",
					"fixedExpensesCents",
					"totalCostCents",
					"netProfitCents",
					"netProfitPercentHundredths",
					"doneAt",
					"createdById",
					"createdAt",
					"updatedAt"
			`,
		);

		if (!updatedRow) {
			throw new AppError(404, "Report not found");
		}

		return updatedRow;
	});

	return computeLiveSummaryTx(db, {
		workspaceId: workspace.id,
		report: updated,
	});
}

export async function getReportSummary(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<ReportSummaryDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:read",
	);

	const report = await db.report.findFirst({
		where: { id: params.reportId, workspaceId: workspace.id },
		select: {
			id: true,
			salesChannel: true,
			status: true,
			canadaProfitsCents: true,
			reimbursementsInputCents: true,
			totalSalesCents: true,
			reimbursementsCents: true,
			totalIncomeCents: true,
			operatingExpenseCents: true,
			fixedExpensesCents: true,
			totalCostCents: true,
			netProfitCents: true,
			netProfitPercentHundredths: true,
			doneAt: true,
		},
	});
	if (!report) {
		throw new AppError(404, "Report not found");
	}

	if (report.status === "DONE") {
		const fixedExpenses = await listFixedExpensesTx(db, {
			workspaceId: workspace.id,
			reportId: report.id,
		});
		return {
			totals: {
				totalSales: toSafeInt(report.totalSalesCents),
				reimbursements: toSafeInt(report.reimbursementsCents),
				totalIncome: toSafeInt(report.totalIncomeCents),
				operatingExpense: toSafeInt(report.operatingExpenseCents),
				fixedExpenses: toSafeInt(report.fixedExpensesCents),
				totalCost: toSafeInt(report.totalCostCents),
				netProfit: toSafeInt(report.netProfitCents),
				netProfitPercent:
					report.netProfitPercentHundredths !== null
						? toSafeInt(report.netProfitPercentHundredths) / 100
						: null,
			},
			canadaProfitsCents: report.canadaProfitsCents,
			reimbursementsInputCents: report.reimbursementsInputCents,
			fixedExpenses,
			doneAt: report.doneAt ? report.doneAt.toISOString() : null,
		};
	}

	return computeLiveSummaryTx(db, {
		workspaceId: workspace.id,
		report,
	});
}

export async function completeReport(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<ReportDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	return db.$transaction(async (tx) => {
		const { report, latestImport } = await lockDraftCompletedReportTx(tx, {
			workspaceId: workspace.id,
			reportId: params.reportId,
			lockMode: "FOR UPDATE",
			doneConflictMessage: "Report is already completed",
		});

		const [hasLinesRow] = await tx.$queryRaw<Array<{ exists: boolean }>>(
			Prisma.sql`
				SELECT EXISTS (
					SELECT 1
					FROM "report_order_line"
					WHERE "reportId" = ${report.id}::uuid
						AND "workspaceId" = ${workspace.id}::uuid
				) AS "exists"
			`,
		);
		if (!hasLinesRow?.exists) {
			throw new AppError(
				409,
				"Report must have at least one order line before saving",
				"CONFLICT",
			);
		}

		const summary = await computeLiveSummaryTx(tx, {
			workspaceId: workspace.id,
			report,
		});

		const { totals } = summary;
		const netProfitPercentHundredths =
			totals.netProfitPercent === null
				? null
				: BigInt(Math.round(totals.netProfitPercent * 100));
		if (netProfitPercentHundredths !== null) {
			toSafeInt(netProfitPercentHundredths);
		}

		const [updated] = await tx.$queryRaw<LockedReportRow[]>(
			Prisma.sql`
				UPDATE "report"
				SET
					"status" = 'DONE'::"ReportStatus",
					"totalSalesCents" = ${BigInt(totals.totalSales)},
					"reimbursementsCents" = ${BigInt(totals.reimbursements)},
					"totalIncomeCents" = ${BigInt(totals.totalIncome)},
					"operatingExpenseCents" = ${BigInt(totals.operatingExpense)},
					"fixedExpensesCents" = ${BigInt(totals.fixedExpenses)},
					"totalCostCents" = ${BigInt(totals.totalCost)},
					"netProfitCents" = ${BigInt(totals.netProfit)},
					"netProfitPercentHundredths" = ${netProfitPercentHundredths},
					"doneAt" = now(),
					"updatedAt" = now()
				WHERE "id" = ${report.id}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
				RETURNING
					"id",
					"workspaceId",
					"name",
					"salesChannel",
					"dateFrom",
					"dateTo",
					"status",
					"canadaProfitsCents",
					"reimbursementsInputCents",
					"totalSalesCents",
					"reimbursementsCents",
					"totalIncomeCents",
					"operatingExpenseCents",
					"fixedExpensesCents",
					"totalCostCents",
					"netProfitCents",
					"netProfitPercentHundredths",
					"doneAt",
					"createdById",
					"createdAt",
					"updatedAt"
			`,
		);

		if (!updated) {
			throw new AppError(404, "Report not found");
		}

		return toReportDto({
			...updated,
			imports: [latestImport],
		});
	});
}

export async function deleteReport(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
	},
): Promise<void> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"report:write",
	);

	await db.$transaction(async (tx) => {
		const report = await lockReportTx(tx, {
			workspaceId: workspace.id,
			reportId: params.reportId,
			lockMode: "FOR UPDATE",
		});

		const latestImport = await getLatestImportStatusTx(tx, report.id);
		if (
			latestImport &&
			(latestImport.status === "UPLOADING" ||
				latestImport.status === "FINALIZING")
		) {
			throw new AppError(
				409,
				"Cannot delete a report while an import is in progress",
				"CONFLICT",
			);
		}

		await tx.$executeRaw(
			Prisma.sql`
				DELETE FROM "report"
				WHERE "id" = ${report.id}::uuid
					AND "workspaceId" = ${workspace.id}::uuid
			`,
		);
	});
}

import "dotenv/config";
import type { ReportStatus, SalesChannel } from "@workspace/shared";
import { prisma } from "../lib/prisma";

if (process.env.NODE_ENV !== "development") {
	throw new Error(
		`seed-reports-dev refuses to run when NODE_ENV=${process.env.NODE_ENV ?? "(unset)"} (must be "development")`,
	);
}

const args = process.argv.slice(2);
const rawWorkspaceId = args.find((a) => !a.startsWith("--"))?.trim();
const isCleanup = args.includes("--cleanup");

if (!rawWorkspaceId) {
	throw new Error(
		"Usage: NODE_ENV=development tsx --env-file=.env src/scripts/seed-reports-dev.ts <workspaceId> [--cleanup]",
	);
}
const workspaceId: string = rawWorkspaceId;

function utcDateDaysFromToday(offsetDays: number): Date {
	const now = new Date();
	return new Date(
		Date.UTC(
			now.getUTCFullYear(),
			now.getUTCMonth(),
			now.getUTCDate() + offsetDays,
		),
	);
}

const CHANNELS: readonly SalesChannel[] = ["AMAZON", "SHOPIFY", "WALMART"];
const STATUSES: readonly ReportStatus[] = ["DRAFT", "DONE"];

async function main() {
	const workspace = await prisma.workspace.findFirst({
		where: { id: workspaceId, deletedAt: null },
		select: { id: true, createdById: true },
	});
	if (!workspace) {
		throw new Error(`Active workspace ${workspaceId} not found`);
	}

	if (isCleanup) {
		const deleted = await prisma.report.deleteMany({
			where: {
				workspaceId: workspace.id,
				name: { startsWith: "DEV-" },
			},
		});
		console.info(
			`Deleted ${deleted.count} DEV- reports from workspace ${workspace.id}`,
		);
		return;
	}

	// Build 30 reports covering:
	// - Last 7 days: inside, overlapping left/right, touching 1 day
	// - Last 30 days: inside, overlapping left/right, touching 1 day
	// - Historical months, duplicate names (tie-break sort), and literal % / _ names
	const ranges: Array<[number, number]> = [
		[-6, 0], // exact last 7 days
		[-4, -1], // inside last 7 days
		[-10, -6], // touching start of last 7 days
		[-12, -5], // overlapping left of last 7 days
		[-2, 4], // overlapping right of last 7 days
		[-29, 0], // exact last 30 days
		[-20, -10], // inside last 30 days
		[-35, -29], // touching start of last 30 days
		[-40, -25], // overlapping left of last 30 days
		[-45, -31], // just outside last 30 days
	];

	const rows = Array.from({ length: 30 }, (_, index) => {
		const [fromOffset, toOffset] = ranges[index % ranges.length] ?? [
			-100 - index,
			-90 - index,
		];
		const extraShift =
			index >= ranges.length ? -30 * Math.floor(index / ranges.length) : 0;
		const channel = CHANNELS[index % CHANNELS.length] ?? "AMAZON";
		const status = STATUSES[index % STATUSES.length] ?? "DRAFT";

		let name = `DEV-Report ${String(index + 1).padStart(2, "0")}`;
		if (index === 2) name = "DEV-100% Promo March";
		if (index === 3) name = "DEV-Q1_underscore_test";
		if (index === 4 || index === 5) name = "DEV-Duplicate Name";

		return {
			workspaceId: workspace.id,
			name,
			salesChannel: channel,
			dateFrom: utcDateDaysFromToday(fromOffset + extraShift),
			dateTo: utcDateDaysFromToday(toOffset + extraShift),
			status,
			createdById: workspace.createdById,
			createdAt: new Date(Date.now() - (30 - index) * 60_000),
		};
	});

	const created = await prisma.report.createMany({ data: rows });
	console.info(
		`Seeded ${created.count} DEV- reports into workspace ${workspace.id}`,
	);
}

main()
	.catch((err) => {
		console.error(err);
		process.exitCode = 1;
	})
	.finally(async () => {
		await prisma.$disconnect();
	});

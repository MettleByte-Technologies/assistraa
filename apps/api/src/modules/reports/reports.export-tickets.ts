import crypto from "node:crypto";
import { env } from "../../config/env";
import { AppError } from "../../lib/app-error";

export type ReportExportFormat = "csv" | "pdf";

export interface ExportTicket {
	ticketId: string;
	userId: string;
	workspaceId: string;
	reportId: string;
	format: ReportExportFormat;
	expiresAtMs: number;
}

export const EXPORT_TICKET_TTL_MS = 60 * 1000;
export const MAX_CONCURRENT_CSV_PER_USER = 2;
export const MAX_CONCURRENT_CSV_PER_PROCESS = 4;

// Single-instance in-memory ticket store; multi-instance deployments would move
// this to Redis (atomic GETDEL) or a Postgres table (DELETE ... RETURNING).
const ticketStore = new Map<string, ExportTicket>();

let activeCsvProcessCount = 0;
const activeCsvUserCounts = new Map<string, number>();

function sweepExpiredTickets(nowMs: number): void {
	for (const [id, ticket] of ticketStore) {
		if (nowMs > ticket.expiresAtMs) {
			ticketStore.delete(id);
		}
	}
}

setInterval(() => {
	sweepExpiredTickets(Date.now());
}, EXPORT_TICKET_TTL_MS).unref();

function signTicketId(ticketId: string): string {
	return crypto
		.createHmac("sha256", env.BETTER_AUTH_SECRET)
		.update(ticketId)
		.digest("hex");
}

function verifyTokenSignature(token: string): string | null {
	const dotIdx = token.indexOf(".");
	if (dotIdx <= 0 || dotIdx === token.length - 1) {
		return null;
	}
	const ticketId = token.slice(0, dotIdx);
	const providedSig = token.slice(dotIdx + 1);
	const expectedSig = signTicketId(ticketId);

	const providedBuf = Buffer.from(providedSig, "utf8");
	const expectedBuf = Buffer.from(expectedSig, "utf8");
	if (providedBuf.length !== expectedBuf.length) {
		return null;
	}
	if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
		return null;
	}
	return ticketId;
}

export function createExportTicket(
	params: {
		userId: string;
		workspaceId: string;
		reportId: string;
		format: ReportExportFormat;
	},
	nowMs: number = Date.now(),
): { token: string; expiresAtMs: number } {
	sweepExpiredTickets(nowMs);
	const ticketId = crypto.randomUUID();
	const expiresAtMs = nowMs + EXPORT_TICKET_TTL_MS;
	ticketStore.set(ticketId, {
		ticketId,
		userId: params.userId,
		workspaceId: params.workspaceId,
		reportId: params.reportId,
		format: params.format,
		expiresAtMs,
	});
	return {
		token: `${ticketId}.${signTicketId(ticketId)}`,
		expiresAtMs,
	};
}

export function consumeExportTicket(
	token: string,
	nowMs: number = Date.now(),
): ExportTicket {
	sweepExpiredTickets(nowMs);
	const ticketId = verifyTokenSignature(token);
	if (!ticketId) {
		throw new AppError(401, "Invalid or expired download link", "UNAUTHORIZED");
	}

	const ticket = ticketStore.get(ticketId);
	if (!ticket) {
		throw new AppError(401, "Invalid or expired download link", "UNAUTHORIZED");
	}

	// Single-use: delete immediately before checking expiry
	ticketStore.delete(ticketId);

	if (nowMs > ticket.expiresAtMs) {
		throw new AppError(401, "Download link has expired", "UNAUTHORIZED");
	}

	return ticket;
}

export function hasCsvConcurrencyCapacity(userId: string): boolean {
	if (activeCsvProcessCount >= MAX_CONCURRENT_CSV_PER_PROCESS) {
		return false;
	}
	const userActive = activeCsvUserCounts.get(userId) ?? 0;
	return userActive < MAX_CONCURRENT_CSV_PER_USER;
}

export function acquireCsvConcurrencySlot(userId: string): () => void {
	if (!hasCsvConcurrencyCapacity(userId)) {
		throw new AppError(
			429,
			"Too many exports in progress. Please try again shortly.",
			"TOO_MANY_REQUESTS",
		);
	}

	activeCsvProcessCount += 1;
	activeCsvUserCounts.set(userId, (activeCsvUserCounts.get(userId) ?? 0) + 1);

	let released = false;
	return () => {
		if (released) return;
		released = true;
		activeCsvProcessCount = Math.max(0, activeCsvProcessCount - 1);
		const current = activeCsvUserCounts.get(userId) ?? 0;
		if (current <= 1) {
			activeCsvUserCounts.delete(userId);
		} else {
			activeCsvUserCounts.set(userId, current - 1);
		}
	};
}

export function resetExportTicketsAndConcurrencyForTests(): void {
	ticketStore.clear();
	activeCsvProcessCount = 0;
	activeCsvUserCounts.clear();
}

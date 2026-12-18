"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY_PREFIX = "assistra:otp-challenge:";
const CHALLENGE_TTL_MS = 10 * 60 * 1000;

export type OtpChallengeMode =
	| "two-factor"
	| "email-verification"
	| "signup-verification";

export interface OtpChallenge {
	mode: OtpChallengeMode;
	email: string;
	resendAvailableAt: number | null;
	createdAt: number;
}

const OTP_CHALLENGE_MODES: readonly OtpChallengeMode[] = [
	"two-factor",
	"email-verification",
	"signup-verification",
];

function isOtpChallenge(value: unknown): value is OtpChallenge {
	if (typeof value !== "object" || value === null) return false;
	const record = value as Record<string, unknown>;
	return (
		typeof record.mode === "string" &&
		OTP_CHALLENGE_MODES.includes(record.mode as OtpChallengeMode) &&
		typeof record.email === "string" &&
		record.email.length > 0 &&
		(record.resendAvailableAt === null ||
			typeof record.resendAvailableAt === "number") &&
		typeof record.createdAt === "number"
	);
}

function storageKey(scope: string): string {
	return `${STORAGE_KEY_PREFIX}${scope}`;
}

function readChallenge(scope: string): OtpChallenge | null {
	if (typeof window === "undefined") return null;
	try {
		const raw = window.sessionStorage.getItem(storageKey(scope));
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (
			!isOtpChallenge(parsed) ||
			Date.now() - parsed.createdAt > CHALLENGE_TTL_MS
		) {
			window.sessionStorage.removeItem(storageKey(scope));
			return null;
		}
		return parsed;
	} catch {
		return null;
	}
}

function writeChallenge(scope: string, challenge: OtpChallenge | null): void {
	if (typeof window === "undefined") return;
	try {
		if (challenge) {
			window.sessionStorage.setItem(
				storageKey(scope),
				JSON.stringify(challenge),
			);
		} else {
			window.sessionStorage.removeItem(storageKey(scope));
		}
	} catch {
		// Storage can be unavailable (private mode, quota); the flow still works in memory.
	}
}

/**
 * Keeps the non-secret parts of a pending OTP challenge (mode + email) in
 * sessionStorage so a page reload does not send the user back to the
 * email/password step. Never stores passwords, OTP codes, or tokens.
 */
export function usePersistedOtpChallenge(scope: string) {
	const [challenge, setChallengeState] = useState<OtpChallenge | null>(null);

	useEffect(() => {
		setChallengeState(readChallenge(scope));
	}, [scope]);

	const setChallenge = useCallback(
		(input: { mode: OtpChallengeMode; email: string }) => {
			const next: OtpChallenge = {
				...input,
				resendAvailableAt: null,
				createdAt: Date.now(),
			};
			writeChallenge(scope, next);
			setChallengeState(next);
		},
		[scope],
	);

	const markResendAvailableAt = useCallback(
		(at: number | null) => {
			setChallengeState((prev) => {
				if (!prev) return prev;
				const next = { ...prev, resendAvailableAt: at };
				writeChallenge(scope, next);
				return next;
			});
		},
		[scope],
	);

	const clearChallenge = useCallback(() => {
		writeChallenge(scope, null);
		setChallengeState(null);
	}, [scope]);

	return { challenge, setChallenge, markResendAvailableAt, clearChallenge };
}

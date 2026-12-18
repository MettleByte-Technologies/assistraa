"use client";

import { useCallback, useEffect, useState } from "react";

export const OTP_RESEND_COOLDOWN_SECONDS = 60;

function secondsUntil(target: number | null): number {
	if (target === null) return 0;
	return Math.max(0, Math.ceil((target - Date.now()) / 1000));
}

export function useOtpCooldown(
	cooldownSeconds = OTP_RESEND_COOLDOWN_SECONDS,
	resumeAt: number | null = null,
) {
	const [secondsLeft, setSecondsLeft] = useState(() => secondsUntil(resumeAt));

	useEffect(() => {
		if (secondsLeft <= 0) return;
		const timer = setInterval(() => {
			setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
		}, 1000);
		return () => clearInterval(timer);
	}, [secondsLeft]);

	const startCooldown = useCallback(() => {
		setSecondsLeft(cooldownSeconds);
	}, [cooldownSeconds]);

	return {
		secondsLeft,
		canResend: secondsLeft === 0,
		startCooldown,
	};
}

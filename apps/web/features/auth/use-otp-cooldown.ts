"use client";

import { useCallback, useEffect, useState } from "react";

export function useOtpCooldown(cooldownSeconds = 60) {
	const [secondsLeft, setSecondsLeft] = useState(0);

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

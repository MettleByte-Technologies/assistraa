"use client";

import { Button } from "@workspace/ui/components/button";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@workspace/ui/components/field";
import {
	InputOTP,
	InputOTPGroup,
	InputOTPSlot,
} from "@workspace/ui/components/input-otp";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
	OTP_RESEND_COOLDOWN_SECONDS,
	useOtpCooldown,
} from "../use-otp-cooldown";
import { FieldErrorMessage } from "./auth-motion";

interface OtpVerificationStepProps {
	title: string;
	subtitle: string;
	submitLabel: string;
	isVerifying: boolean;
	isResending: boolean;
	errorMessage: string | null;
	onVerify: (code: string) => void | Promise<void>;
	onResend: () => void | Promise<void>;
	onBack?: () => void;
	backLabel?: string;
	resendAvailableAt?: number | null;
	onResendCooldownStart?: (resendAt: number) => void;
}

export function OtpVerificationStep({
	title,
	subtitle,
	submitLabel,
	isVerifying,
	isResending,
	errorMessage,
	onVerify,
	onResend,
	onBack,
	backLabel = "Back",
	resendAvailableAt = null,
	onResendCooldownStart,
}: OtpVerificationStepProps) {
	const [code, setCode] = useState("");
	const { secondsLeft, canResend, startCooldown } = useOtpCooldown(
		OTP_RESEND_COOLDOWN_SECONDS,
		resendAvailableAt,
	);

	const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (code.length !== 6 || isVerifying) return;
		try {
			await onVerify(code);
		} catch {
			// Error surfaced through errorMessage
		}
	};

	const handleResend = async () => {
		if (!canResend || isResending) return;
		try {
			await onResend();
		} catch {
			// Error surfaced through errorMessage
			return;
		}
		startCooldown();
		onResendCooldownStart?.(Date.now() + OTP_RESEND_COOLDOWN_SECONDS * 1000);
	};

	return (
		<div className="flex flex-col gap-6">
			<form onSubmit={handleSubmit}>
				<FieldGroup className="gap-5">
					<div className="flex flex-col items-center gap-1.5 text-center">
						<Link
							href="/"
							className="mb-1 flex flex-col items-center gap-2 font-medium"
						>
							<div className="flex size-8 items-center justify-center rounded-md">
								<Image
									src="/green_logo.svg"
									alt="Assistra"
									width={32}
									height={32}
									priority
								/>
							</div>
							<span className="sr-only">Assistra</span>
						</Link>
						<h1 className="type-h1">{title}</h1>
						<FieldDescription className="type-body-sm">
							{subtitle}
						</FieldDescription>
					</div>

					<Field>
						<FieldLabel htmlFor="otp-input" className="type-label sr-only">
							Verification code
						</FieldLabel>
						<div className="flex justify-center">
							<InputOTP
								id="otp-input"
								maxLength={6}
								value={code}
								onChange={setCode}
								disabled={isVerifying}
								autoFocus
							>
								<InputOTPGroup>
									<InputOTPSlot index={0} />
									<InputOTPSlot index={1} />
									<InputOTPSlot index={2} />
									<InputOTPSlot index={3} />
									<InputOTPSlot index={4} />
									<InputOTPSlot index={5} />
								</InputOTPGroup>
							</InputOTP>
						</div>
						<FieldErrorMessage message={errorMessage} className="text-center" />
					</Field>

					<Field>
						<Button
							type="submit"
							className="w-full"
							disabled={code.length !== 6 || isVerifying}
						>
							{isVerifying ? "Verifying..." : submitLabel}
						</Button>
					</Field>

					<div className="flex flex-col items-center gap-2 text-center">
						<FieldDescription className="type-body-sm">
							Didn&apos;t receive a code?{" "}
							<button
								type="button"
								onClick={handleResend}
								disabled={!canResend || isResending}
								className="font-medium text-foreground underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-50"
							>
								{isResending
									? "Sending..."
									: canResend
										? "Resend code"
										: `Resend in ${secondsLeft}s`}
							</button>
						</FieldDescription>

						{onBack ? (
							<button
								type="button"
								onClick={onBack}
								className="type-caption text-muted-foreground underline underline-offset-4 hover:text-foreground"
							>
								{backLabel}
							</button>
						) : null}
					</div>
				</FieldGroup>
			</form>
		</div>
	);
}

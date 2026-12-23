"use client";

import { EyeIcon, EyeSlashIcon } from "@assistra/icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { type LoginInput, loginSchema } from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { toast } from "@workspace/ui/components/toast";
import { cn } from "@workspace/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { ApiError } from "@/lib/axios";
import { fetchCurrentUser } from "../api";
import {
	authKeys,
	useLoginMutation,
	useResendLoginOtpMutation,
	useResendSignupOtpMutation,
	useVerifyLoginOtpMutation,
	useVerifySignupOtpMutation,
} from "../hooks";
import { clearSessionHint, markSessionActive } from "../session-hint";
import { usePersistedOtpChallenge } from "../use-persisted-otp-challenge";
import { FieldErrorMessage } from "./auth-motion";
import { OtpVerificationStep } from "./otp-verification-step";

function isExpiredTwoFactorChallenge(error: unknown): boolean {
	return (
		error instanceof ApiError &&
		/two.?factor cookie|sign in again/i.test(error.message)
	);
}

export function LoginForm({
	className,
	...props
}: React.ComponentProps<"div">) {
	const router = useRouter();
	const queryClient = useQueryClient();
	const { challenge, setChallenge, clearChallenge, markResendAvailableAt } =
		usePersistedOtpChallenge("login");
	const [showPassword, setShowPassword] = useState(false);
	const [isRedirecting, setIsRedirecting] = useState(false);
	const [sessionLoadError, setSessionLoadError] = useState<string | null>(null);

	const loginMutation = useLoginMutation();
	const verifyLoginOtpMutation = useVerifyLoginOtpMutation();
	const resendLoginOtpMutation = useResendLoginOtpMutation();
	const verifySignupOtpMutation = useVerifySignupOtpMutation();
	const resendSignupOtpMutation = useResendSignupOtpMutation();

	const form = useForm<LoginInput>({
		resolver: zodResolver(loginSchema),
		mode: "onBlur",
		reValidateMode: "onChange",
		defaultValues: {
			email: "",
			password: "",
		},
	});

	useEffect(() => {
		if (challenge) {
			form.setValue("email", challenge.email);
			router.prefetch("/products");
			router.prefetch("/onboarding");
		}
	}, [challenge, form, router]);

	const navigateAfterSession = async () => {
		setSessionLoadError(null);
		setIsRedirecting(true);
		markSessionActive();
		try {
			const user = await queryClient.fetchQuery({
				queryKey: authKeys.me(),
				queryFn: fetchCurrentUser,
				staleTime: 0,
			});
			clearChallenge();
			router.replace(user.onboardingCompleted ? "/products" : "/onboarding");
		} catch (error) {
			setIsRedirecting(false);
			clearSessionHint();
			setSessionLoadError(
				error instanceof ApiError
					? error.message
					: "Unable to load your session. Please try again.",
			);
		}
	};

	const onSubmit = async (values: LoginInput) => {
		loginMutation.reset();
		setSessionLoadError(null);
		try {
			const result = await loginMutation.mutateAsync(values);
			if ("twoFactorRedirect" in result && result.twoFactorRedirect) {
				setChallenge({ mode: "two-factor", email: values.email });
				return;
			}
			toast.add({
				title: "Signed in successfully",
				type: "success",
			});
			await navigateAfterSession();
		} catch (error) {
			if (
				error instanceof ApiError &&
				error.status === 403 &&
				error.code === "EMAIL_NOT_VERIFIED"
			) {
				setChallenge({ mode: "email-verification", email: values.email });
			}
		}
	};

	const apiError =
		loginMutation.error instanceof ApiError
			? loginMutation.error.message
			: loginMutation.error
				? "Invalid email or password."
				: sessionLoadError;

	const otpChallenge =
		challenge && challenge.mode !== "signup-verification" ? challenge : null;
	const isTwoFactor = otpChallenge?.mode === "two-factor";
	const activeVerify = isTwoFactor
		? verifyLoginOtpMutation
		: verifySignupOtpMutation;
	const activeResend = isTwoFactor
		? resendLoginOtpMutation
		: resendSignupOtpMutation;

	const otpError =
		activeVerify.error instanceof ApiError
			? activeVerify.error.message
			: activeVerify.error
				? "Invalid or expired verification code."
				: activeResend.error instanceof ApiError
					? activeResend.error.message
					: sessionLoadError;

	return (
		<div className={cn("flex flex-col gap-6", className)} {...props}>
			<AnimatePresence mode="wait" initial={false}>
				{isRedirecting ? (
					<motion.div
						key="redirecting"
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -8 }}
						transition={{ duration: 0.2, ease: "easeOut" }}
						className="flex flex-col items-center gap-3 py-8 text-center"
					>
						<div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
						<p className="type-body-sm text-muted-foreground">
							Signing you in...
						</p>
					</motion.div>
				) : otpChallenge ? (
					<motion.div
						key="otp-challenge"
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -8 }}
						transition={{ duration: 0.2, ease: "easeOut" }}
					>
						<OtpVerificationStep
							title={isTwoFactor ? "Enter login code" : "Verify your email"}
							subtitle={
								isTwoFactor
									? `We sent a 6-digit login code to ${otpChallenge.email}`
									: `Your email isn't verified yet. Enter the 6-digit code sent to ${otpChallenge.email}`
							}
							submitLabel={isTwoFactor ? "Verify & Sign in" : "Verify email"}
							isVerifying={activeVerify.isPending}
							isResending={activeResend.isPending}
							errorMessage={otpError}
							resendAvailableAt={otpChallenge.resendAvailableAt}
							onResendCooldownStart={markResendAvailableAt}
							onVerify={async (code) => {
								setSessionLoadError(null);
								try {
									if (isTwoFactor) {
										await verifyLoginOtpMutation.mutateAsync({ code });
										toast.add({
											title: "Signed in successfully",
											type: "success",
										});
									} else {
										await verifySignupOtpMutation.mutateAsync({
											email: otpChallenge.email,
											otp: code,
										});
										toast.add({
											title: "Email verified successfully",
											type: "success",
										});
									}
									await navigateAfterSession();
								} catch (error) {
									if (isTwoFactor && isExpiredTwoFactorChallenge(error)) {
										clearChallenge();
									}
								}
							}}
							onResend={async () => {
								try {
									if (isTwoFactor) {
										await resendLoginOtpMutation.mutateAsync();
									} else {
										await resendSignupOtpMutation.mutateAsync(
											otpChallenge.email,
										);
									}
								} catch (error) {
									if (isTwoFactor && isExpiredTwoFactorChallenge(error)) {
										clearChallenge();
									}
									throw error;
								}
							}}
							onBack={() => {
								verifyLoginOtpMutation.reset();
								resendLoginOtpMutation.reset();
								verifySignupOtpMutation.reset();
								resendSignupOtpMutation.reset();
								setSessionLoadError(null);
								clearChallenge();
							}}
							backLabel="Back to sign in"
						/>
					</motion.div>
				) : (
					<motion.form
						key="login-form"
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -8 }}
						transition={{ duration: 0.2, ease: "easeOut" }}
						onSubmit={form.handleSubmit(onSubmit)}
						noValidate
					>
						<FieldGroup className="gap-4">
							<div className="mb-2 flex flex-col items-center gap-1.5 text-center">
								<Link
									href="/"
									prefetch={false}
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
								<h1 className="type-h1">Welcome back</h1>
								<FieldDescription className="type-body-sm">
									Don&apos;t have an account?{" "}
									<Link
										href="/signup"
										className="underline underline-offset-4 hover:text-foreground"
									>
										Sign up
									</Link>
								</FieldDescription>
							</div>

							<Field className="gap-1.5">
								<FieldLabel htmlFor="email" className="type-label">
									Email
								</FieldLabel>
								<Input
									id="email"
									type="email"
									placeholder="m@example.com"
									autoComplete="email"
									aria-invalid={Boolean(form.formState.errors.email)}
									{...form.register("email")}
								/>
								<FieldErrorMessage
									message={form.formState.errors.email?.message}
								/>
							</Field>

							<Field className="gap-1.5">
								<div className="flex items-center justify-between">
									<FieldLabel htmlFor="password" className="type-label">
										Password
									</FieldLabel>
									<Link
										href="/forgot-password"
										prefetch={false}
										className="type-caption text-muted-foreground underline underline-offset-4 hover:text-foreground"
									>
										Forgot password?
									</Link>
								</div>
								<div className="relative">
									<Input
										id="password"
										type={showPassword ? "text" : "password"}
										placeholder="Enter your password"
										autoComplete="current-password"
										className="pr-10"
										aria-invalid={Boolean(form.formState.errors.password)}
										{...form.register("password")}
									/>
									<button
										type="button"
										onClick={() => setShowPassword((prev) => !prev)}
										aria-label={
											showPassword ? "Hide password" : "Show password"
										}
										className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground"
									>
										{showPassword ? (
											<EyeSlashIcon className="size-4" />
										) : (
											<EyeIcon className="size-4" />
										)}
									</button>
								</div>
								<FieldErrorMessage
									message={form.formState.errors.password?.message}
								/>
							</Field>

							<FieldErrorMessage message={apiError} className="text-center" />

							<Field className="pt-1">
								<Button
									type="submit"
									className="w-full"
									disabled={loginMutation.isPending}
								>
									{loginMutation.isPending ? "Signing in..." : "Sign in"}
								</Button>
							</Field>
						</FieldGroup>
					</motion.form>
				)}
			</AnimatePresence>
		</div>
	);
}

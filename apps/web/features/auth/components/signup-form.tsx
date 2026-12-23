"use client";

import { EyeIcon, EyeSlashIcon } from "@assistra/icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { type SignupInput, signupSchema } from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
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
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { ROLE_LABELS } from "@/features/workspaces/labels";
import { ApiError } from "@/lib/axios";
import { fetchCurrentUser } from "../api";
import {
	authKeys,
	useInvitationLookupQuery,
	useResendSignupOtpMutation,
	useSignUpMutation,
	useVerifySignupOtpMutation,
} from "../hooks";
import { clearSessionHint, markSessionActive } from "../session-hint";
import { usePersistedOtpChallenge } from "../use-persisted-otp-challenge";
import { FieldErrorMessage } from "./auth-motion";
import { OtpVerificationStep } from "./otp-verification-step";

export function SignupForm({
	className,
	...props
}: React.ComponentProps<"div">) {
	const router = useRouter();
	const queryClient = useQueryClient();
	const searchParams = useSearchParams();
	const inviteToken = searchParams.get("invite");

	const { challenge, setChallenge, clearChallenge, markResendAvailableAt } =
		usePersistedOtpChallenge("signup");
	const pendingEmail =
		challenge?.mode === "signup-verification" ? challenge.email : null;
	const [showPassword, setShowPassword] = useState(false);
	const [showConfirmPassword, setShowConfirmPassword] = useState(false);
	const [isRedirecting, setIsRedirecting] = useState(false);
	const [sessionLoadError, setSessionLoadError] = useState<string | null>(null);

	const {
		data: inviteDetails,
		isLoading: isLookingUpInvite,
		error: inviteLookupError,
	} = useInvitationLookupQuery(inviteToken);
	const signUpMutation = useSignUpMutation();
	const verifyOtpMutation = useVerifySignupOtpMutation();
	const resendOtpMutation = useResendSignupOtpMutation();

	const form = useForm<SignupInput>({
		resolver: zodResolver(signupSchema),
		mode: "onBlur",
		reValidateMode: "onChange",
		defaultValues: {
			email: "",
			password: "",
			confirmPassword: "",
			termsAccepted: undefined,
		},
	});

	useEffect(() => {
		if (inviteDetails?.email) {
			form.setValue("email", inviteDetails.email, { shouldValidate: true });
		}
	}, [inviteDetails?.email, form]);

	useEffect(() => {
		if (pendingEmail) {
			router.prefetch("/onboarding");
			router.prefetch("/products");
		}
	}, [pendingEmail, router]);

	const onSubmit = async (values: SignupInput) => {
		signUpMutation.reset();
		const targetEmail = inviteDetails?.email ?? values.email;
		try {
			await signUpMutation.mutateAsync({
				email: targetEmail,
				password: values.password,
				termsAccepted: true,
				...(inviteToken && inviteDetails ? { inviteToken } : {}),
			});
			setChallenge({ mode: "signup-verification", email: targetEmail });
		} catch {
			// Error handled via signUpMutation.error
		}
	};

	const otpError =
		verifyOtpMutation.error instanceof ApiError
			? verifyOtpMutation.error.message
			: verifyOtpMutation.error
				? "Invalid or expired verification code."
				: resendOtpMutation.error instanceof ApiError
					? resendOtpMutation.error.message
					: sessionLoadError;

	const apiError =
		signUpMutation.error instanceof ApiError
			? signUpMutation.error.message
			: signUpMutation.error
				? "Unable to create account. Please try again."
				: null;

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
							Setting up your workspace...
						</p>
					</motion.div>
				) : pendingEmail ? (
					<motion.div
						key="otp-step"
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -8 }}
						transition={{ duration: 0.2, ease: "easeOut" }}
					>
						<OtpVerificationStep
							title="Verify your email"
							subtitle={`We sent a 6-digit verification code to ${pendingEmail}`}
							submitLabel="Verify email"
							isVerifying={verifyOtpMutation.isPending}
							isResending={resendOtpMutation.isPending}
							errorMessage={otpError}
							resendAvailableAt={challenge?.resendAvailableAt ?? null}
							onResendCooldownStart={markResendAvailableAt}
							onVerify={async (otp) => {
								setSessionLoadError(null);
								await verifyOtpMutation.mutateAsync({
									email: pendingEmail,
									otp,
								});
								setIsRedirecting(true);
								toast.add({
									title: "Email verified successfully",
									type: "success",
								});
								markSessionActive();
								try {
									const user = await queryClient.fetchQuery({
										queryKey: authKeys.me(),
										queryFn: fetchCurrentUser,
										staleTime: 0,
									});
									clearChallenge();
									router.replace(
										user.onboardingCompleted ? "/products" : "/onboarding",
									);
								} catch (error) {
									setIsRedirecting(false);
									clearSessionHint();
									setSessionLoadError(
										error instanceof ApiError
											? error.message
											: "Your email was verified, but we could not start your session. Please sign in.",
									);
								}
							}}
							onResend={async () => {
								await resendOtpMutation.mutateAsync(pendingEmail);
							}}
							onBack={() => {
								verifyOtpMutation.reset();
								resendOtpMutation.reset();
								setSessionLoadError(null);
								form.setValue("email", pendingEmail);
								clearChallenge();
							}}
							backLabel="Use a different email"
						/>
					</motion.div>
				) : (
					<motion.form
						key="signup-form"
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
								<h1 className="type-h1">Create an account</h1>
								<FieldDescription className="type-body-sm">
									Already have an account?{" "}
									<Link
										href="/login"
										className="underline underline-offset-4 hover:text-foreground"
									>
										Sign in
									</Link>
								</FieldDescription>
							</div>

							<Field className="gap-1.5">
								{inviteToken && inviteDetails ? (
									<div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
										Invited by{" "}
										<span className="font-medium text-foreground">
											{inviteDetails.inviterName}
										</span>
										{inviteDetails.organizationName
											? ` to ${inviteDetails.organizationName}`
											: ""}{" "}
										as{" "}
										<span className="font-medium text-foreground">
											{ROLE_LABELS[inviteDetails.role]}
										</span>
										.
									</div>
								) : null}
								{inviteToken && inviteLookupError ? (
									<div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
										This invitation link is invalid or has expired. You can
										still{" "}
										<Link
											href="/signup"
											className="underline underline-offset-4"
										>
											create a regular account
										</Link>
										.
									</div>
								) : null}
								<FieldLabel htmlFor="email" className="type-label">
									Email
								</FieldLabel>
								<Input
									id="email"
									type="email"
									placeholder="m@example.com"
									autoComplete="email"
									readOnly={Boolean(inviteToken && inviteDetails)}
									disabled={Boolean(
										inviteToken && (isLookingUpInvite || inviteDetails),
									)}
									aria-invalid={Boolean(form.formState.errors.email)}
									{...form.register("email")}
								/>
								<FieldErrorMessage
									message={form.formState.errors.email?.message}
								/>
							</Field>

							<Field className="gap-1.5">
								<FieldLabel htmlFor="password" className="type-label">
									Password
								</FieldLabel>
								<div className="relative">
									<Input
										id="password"
										type={showPassword ? "text" : "password"}
										placeholder="At least 8 characters"
										autoComplete="new-password"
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

							<Field className="gap-1.5">
								<FieldLabel htmlFor="confirmPassword" className="type-label">
									Confirm Password
								</FieldLabel>
								<div className="relative">
									<Input
										id="confirmPassword"
										type={showConfirmPassword ? "text" : "password"}
										placeholder="Re-enter your password"
										autoComplete="new-password"
										className="pr-10"
										aria-invalid={Boolean(
											form.formState.errors.confirmPassword,
										)}
										{...form.register("confirmPassword")}
									/>
									<button
										type="button"
										onClick={() => setShowConfirmPassword((prev) => !prev)}
										aria-label={
											showConfirmPassword
												? "Hide confirm password"
												: "Show confirm password"
										}
										className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground"
									>
										{showConfirmPassword ? (
											<EyeSlashIcon className="size-4" />
										) : (
											<EyeIcon className="size-4" />
										)}
									</button>
								</div>
								<FieldErrorMessage
									message={form.formState.errors.confirmPassword?.message}
								/>
							</Field>

							<Field className="gap-1.5 pt-1">
								<div className="flex items-start gap-2.5">
									<Controller
										control={form.control}
										name="termsAccepted"
										render={({ field }) => (
											<Checkbox
												id="termsAccepted"
												checked={field.value === true}
												onCheckedChange={(checked) =>
													field.onChange(checked === true ? true : undefined)
												}
												aria-invalid={Boolean(
													form.formState.errors.termsAccepted,
												)}
												className="mt-0.5 shrink-0"
											/>
										)}
									/>
									<label
										htmlFor="termsAccepted"
										className="type-body-sm cursor-pointer font-normal leading-snug text-muted-foreground"
									>
										I agree to the{" "}
										<Link
											href="/terms"
											prefetch={false}
											className="text-foreground underline underline-offset-4"
										>
											Terms of Service
										</Link>{" "}
										and{" "}
										<Link
											href="/privacy"
											prefetch={false}
											className="text-foreground underline underline-offset-4"
										>
											Privacy Policy
										</Link>
										.
									</label>
								</div>
								<FieldErrorMessage
									message={form.formState.errors.termsAccepted?.message}
								/>
							</Field>

							<FieldErrorMessage message={apiError} className="text-center" />

							<Field className="pt-1">
								<Button
									type="submit"
									className="w-full"
									disabled={signUpMutation.isPending}
								>
									{signUpMutation.isPending
										? "Creating account..."
										: "Create Account"}
								</Button>
							</Field>
						</FieldGroup>
					</motion.form>
				)}
			</AnimatePresence>
		</div>
	);
}

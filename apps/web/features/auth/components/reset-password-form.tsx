"use client";

import { EyeIcon, EyeSlashIcon, TickCircleIcon } from "@assistra/icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { resetPasswordSchema } from "@workspace/shared";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "@/lib/axios";
import { useResetPasswordMutation } from "../hooks";
import { FieldErrorMessage } from "./auth-motion";

const resetPasswordFormSchema = resetPasswordSchema
	.extend({
		confirmPassword: z.string().min(1, "Please confirm your new password"),
	})
	.refine((data) => data.newPassword === data.confirmPassword, {
		message: "Passwords do not match",
		path: ["confirmPassword"],
	});

type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;

export function ResetPasswordForm({
	className,
	...props
}: React.ComponentProps<"div">) {
	const searchParams = useSearchParams();
	const token = searchParams.get("token")?.trim() ?? "";

	const [isSuccess, setIsSuccess] = useState(false);
	const [showPassword, setShowPassword] = useState(false);
	const [showConfirmPassword, setShowConfirmPassword] = useState(false);

	const resetPasswordMutation = useResetPasswordMutation();

	const form = useForm<ResetPasswordFormValues>({
		resolver: zodResolver(resetPasswordFormSchema),
		mode: "onBlur",
		reValidateMode: "onChange",
		defaultValues: {
			token,
			newPassword: "",
			confirmPassword: "",
		},
	});

	const onSubmit = async (values: ResetPasswordFormValues) => {
		resetPasswordMutation.reset();
		try {
			await resetPasswordMutation.mutateAsync({
				token,
				newPassword: values.newPassword,
			});
			setIsSuccess(true);
		} catch {
			// Error surfaced via resetPasswordMutation.error
		}
	};

	const apiError =
		resetPasswordMutation.error instanceof ApiError
			? resetPasswordMutation.error.message
			: resetPasswordMutation.error
				? "This reset link is invalid or has expired."
				: null;

	if (!token) {
		return (
			<div className={cn("flex flex-col gap-6", className)} {...props}>
				<FieldGroup className="gap-5">
					<div className="flex flex-col items-center gap-2 text-center">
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
						<h1 className="type-h1">Invalid reset link</h1>
						<FieldDescription className="type-body-sm">
							This password reset link is missing or invalid. Please request a
							new one.
						</FieldDescription>
					</div>

					<Field>
						<Link
							href="/forgot-password"
							className={cn(buttonVariants(), "w-full")}
						>
							Request new reset link
						</Link>
					</Field>
				</FieldGroup>
			</div>
		);
	}

	return (
		<div className={cn("flex flex-col gap-6", className)} {...props}>
			<AnimatePresence mode="wait" initial={false}>
				{isSuccess ? (
					<motion.div
						key="reset-success"
						initial={{ opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -8 }}
						transition={{ duration: 0.2, ease: "easeOut" }}
					>
						<FieldGroup className="gap-5">
							<div className="flex flex-col items-center gap-2 text-center">
								<div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
									<TickCircleIcon className="size-5" />
								</div>
								<h1 className="type-h1">Password updated</h1>
								<FieldDescription className="type-body-sm">
									Your password has been reset. You can now sign in with your
									new password.
								</FieldDescription>
							</div>

							<Field>
								<Link href="/login" className={cn(buttonVariants(), "w-full")}>
									Sign in
								</Link>
							</Field>
						</FieldGroup>
					</motion.div>
				) : (
					<motion.form
						key="reset-form"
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
								<h1 className="type-h1">Set a new password</h1>
								<FieldDescription className="type-body-sm">
									Choose a strong password of at least 8 characters.
								</FieldDescription>
							</div>

							<Field className="gap-1.5">
								<FieldLabel htmlFor="newPassword" className="type-label">
									New Password
								</FieldLabel>
								<div className="relative">
									<Input
										id="newPassword"
										type={showPassword ? "text" : "password"}
										placeholder="At least 8 characters"
										autoComplete="new-password"
										className="pr-10"
										aria-invalid={Boolean(form.formState.errors.newPassword)}
										{...form.register("newPassword")}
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
									message={form.formState.errors.newPassword?.message}
								/>
							</Field>

							<Field className="gap-1.5">
								<FieldLabel htmlFor="confirmPassword" className="type-label">
									Confirm New Password
								</FieldLabel>
								<div className="relative">
									<Input
										id="confirmPassword"
										type={showConfirmPassword ? "text" : "password"}
										placeholder="Re-enter your new password"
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

							<FieldErrorMessage
								message={apiError}
								className="type-caption text-center text-destructive"
							/>

							<Field className="pt-1">
								<Button
									type="submit"
									className="w-full"
									disabled={resetPasswordMutation.isPending}
								>
									{resetPasswordMutation.isPending
										? "Updating password..."
										: "Reset password"}
								</Button>
							</Field>
						</FieldGroup>
					</motion.form>
				)}
			</AnimatePresence>
		</div>
	);
}

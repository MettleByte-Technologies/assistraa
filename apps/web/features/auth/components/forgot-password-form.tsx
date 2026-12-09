"use client";

import { ArrowLeftIcon, TickCircleIcon } from "@assistra/icons";
import { zodResolver } from "@hookform/resolvers/zod";
import {
	type ForgotPasswordInput,
	forgotPasswordSchema,
} from "@workspace/shared";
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
import { useState } from "react";
import { useForm } from "react-hook-form";
import { ApiError } from "@/lib/axios";
import { useForgotPasswordMutation } from "../hooks";
import { FieldErrorMessage } from "./auth-motion";

export function ForgotPasswordForm({
	className,
	...props
}: React.ComponentProps<"div">) {
	const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
	const forgotPasswordMutation = useForgotPasswordMutation();

	const form = useForm<ForgotPasswordInput>({
		resolver: zodResolver(forgotPasswordSchema),
		mode: "onBlur",
		reValidateMode: "onChange",
		defaultValues: {
			email: "",
		},
	});

	const onSubmit = async (values: ForgotPasswordInput) => {
		forgotPasswordMutation.reset();
		try {
			await forgotPasswordMutation.mutateAsync(values);
			setSubmittedEmail(values.email);
		} catch {
			// Error surfaced via forgotPasswordMutation.error
		}
	};

	const apiError =
		forgotPasswordMutation.error instanceof ApiError
			? forgotPasswordMutation.error.message
			: forgotPasswordMutation.error
				? "Unable to process request. Please try again."
				: null;

	return (
		<div className={cn("flex flex-col gap-6", className)} {...props}>
			<AnimatePresence mode="wait" initial={false}>
				{submittedEmail ? (
					<motion.div
						key="forgot-sent"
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
								<h1 className="type-h1">Check your email</h1>
								<FieldDescription className="type-body-sm">
									If an account exists for{" "}
									<span className="font-medium text-foreground">
										{submittedEmail}
									</span>
									, we&apos;ve sent a password reset link.
								</FieldDescription>
							</div>

							<Field>
								<Link href="/login" className={cn(buttonVariants(), "w-full")}>
									Back to sign in
								</Link>
							</Field>

							<div className="text-center">
								<button
									type="button"
									onClick={() => {
										forgotPasswordMutation.reset();
										setSubmittedEmail(null);
									}}
									className="type-caption text-muted-foreground underline underline-offset-4 hover:text-foreground"
								>
									Try a different email
								</button>
							</div>
						</FieldGroup>
					</motion.div>
				) : (
					<motion.form
						key="forgot-form"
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
								<h1 className="type-h1">Reset your password</h1>
								<FieldDescription className="type-body-sm">
									Enter your email address and we&apos;ll send you a reset link.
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

							<FieldErrorMessage
								message={apiError}
								className="type-caption text-center text-destructive"
							/>

							<Field className="pt-1">
								<Button
									type="submit"
									className="w-full"
									disabled={forgotPasswordMutation.isPending}
								>
									{forgotPasswordMutation.isPending
										? "Sending reset link..."
										: "Send reset link"}
								</Button>
							</Field>

							<div className="flex justify-center pt-1">
								<Link
									href="/login"
									className="type-body-sm inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
								>
									<ArrowLeftIcon className="size-3.5" />
									Back to sign in
								</Link>
							</div>
						</FieldGroup>
					</motion.form>
				)}
			</AnimatePresence>
		</div>
	);
}

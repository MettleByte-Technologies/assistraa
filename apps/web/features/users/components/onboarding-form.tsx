"use client";

import {
	ArrowLeftIcon,
	BuildingsIcon,
	TickCircleIcon,
	UserIcon,
} from "@assistra/icons";
import { zodResolver } from "@hookform/resolvers/zod";
import {
	INDUSTRIES,
	type InvitedOnboardingInput,
	invitedOnboardingSchema,
	JOB_ROLES,
	type OnboardingInput,
	onboardingSchema,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
} from "@workspace/ui/components/combobox";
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
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { HttpUrlInput } from "@/components/http-url-input";
import { FieldErrorMessage } from "@/features/auth/components/auth-motion";
import { useCurrentUser } from "@/features/auth/hooks";
import { ApiError } from "@/lib/axios";
import { useOnboardingMutation } from "../hooks";

const ACCOUNT_OPTIONS = [
	{
		value: "INDIVIDUAL",
		title: "Individual",
		description: "Own everything individually",
		Icon: UserIcon,
	},
	{
		value: "ORGANIZATION",
		title: "Organization",
		description: "Collaborate with team members",
		Icon: BuildingsIcon,
	},
] as const;

type IndustryItem = (typeof INDUSTRIES)[number];

type OnboardingFormValues = {
	accountType: "INDIVIDUAL" | "ORGANIZATION";
	firstName: string;
	lastName: string;
	jobRole: OnboardingInput["jobRole"] | "";
	industry: OnboardingInput["industry"] | "";
	organizationName: string;
	organizationWebsiteUrl: string;
};

export function OnboardingForm({
	className,
	...props
}: React.ComponentProps<"div">) {
	const router = useRouter();
	const { data: currentUser } = useCurrentUser();
	const isInviteMode = Boolean(currentUser?.hasPendingInvite);
	const [step, setStep] = useState<1 | 2>(1);
	const onboardingMutation = useOnboardingMutation();

	const activeSchema = isInviteMode
		? invitedOnboardingSchema
		: onboardingSchema;

	const form = useForm<OnboardingFormValues>({
		resolver: zodResolver(
			activeSchema as unknown as Parameters<typeof zodResolver>[0],
		) as never,
		mode: "onBlur",
		reValidateMode: "onChange",
		defaultValues: {
			accountType: "INDIVIDUAL",
			firstName: "",
			lastName: "",
			jobRole: "",
			industry: "",
			organizationName: "",
			organizationWebsiteUrl: "",
		},
	});

	const effectiveStep = isInviteMode ? 2 : step;
	const accountType = form.watch("accountType");

	const handleContinueToStep2 = () => {
		if (accountType === "INDIVIDUAL") {
			form.clearErrors(["organizationName", "organizationWebsiteUrl"]);
		}
		setStep(2);
	};

	const onSubmit = async (values: OnboardingFormValues) => {
		onboardingMutation.reset();
		const payload: OnboardingInput | InvitedOnboardingInput = isInviteMode
			? {
					firstName: values.firstName,
					lastName: values.lastName,
					jobRole: values.jobRole as OnboardingInput["jobRole"],
					industry: values.industry as OnboardingInput["industry"],
				}
			: values.accountType === "ORGANIZATION"
				? {
						accountType: "ORGANIZATION",
						firstName: values.firstName,
						lastName: values.lastName,
						jobRole: values.jobRole as OnboardingInput["jobRole"],
						industry: values.industry as OnboardingInput["industry"],
						organizationName: values.organizationName,
						organizationWebsiteUrl: values.organizationWebsiteUrl,
					}
				: {
						accountType: "INDIVIDUAL",
						firstName: values.firstName,
						lastName: values.lastName,
						jobRole: values.jobRole as OnboardingInput["jobRole"],
						industry: values.industry as OnboardingInput["industry"],
					};

		try {
			await onboardingMutation.mutateAsync(payload);
			router.replace("/products");
		} catch {
			// Error surfaced via onboardingMutation.error
		}
	};

	const apiError =
		onboardingMutation.error instanceof ApiError
			? onboardingMutation.error.message
			: onboardingMutation.error
				? "Unable to complete setup. Please try again."
				: null;

	return (
		<div className={cn("flex flex-col gap-6", className)} {...props}>
			<div className="flex w-full flex-col items-start gap-4">
				<Link href="/" className="flex items-center justify-center rounded-md">
					<Image
						src="/green_logo.svg"
						alt="Assistra"
						width={32}
						height={32}
						priority
					/>
				</Link>

				{!isInviteMode ? (
					<div className="flex w-full flex-col gap-1.5">
						<div className="flex items-center justify-between text-muted-foreground">
							<span className="type-caption">Step {effectiveStep} of 2</span>
							<span className="type-caption">
								{effectiveStep === 1 ? "Account type" : "Your details"}
							</span>
						</div>
						<div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
							<motion.div
								className="h-full rounded-full bg-primary"
								initial={false}
								animate={{ width: effectiveStep === 1 ? "50%" : "100%" }}
								transition={{ duration: 0.25, ease: "easeOut" }}
							/>
						</div>
					</div>
				) : null}
			</div>

			<form onSubmit={form.handleSubmit(onSubmit)} noValidate>
				<AnimatePresence mode="wait" initial={false}>
					{effectiveStep === 1 ? (
						<motion.div
							key="step-1"
							initial={{ opacity: 0, x: -12 }}
							animate={{ opacity: 1, x: 0 }}
							exit={{ opacity: 0, x: -12 }}
							transition={{ duration: 0.2, ease: "easeOut" }}
						>
							<FieldGroup className="gap-5">
								<div className="flex flex-col items-start gap-1.5 text-left">
									<h1 className="type-h1">How will you use Assistra?</h1>
									<FieldDescription className="type-body-sm">
										Choose the workspace setup that fits your workflow.
									</FieldDescription>
								</div>

								<Controller
									control={form.control}
									name="accountType"
									render={({ field }) => (
										<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
											{ACCOUNT_OPTIONS.map(
												({ value, title, description, Icon }) => {
													const isSelected = field.value === value;
													return (
														<button
															key={value}
															type="button"
															aria-pressed={isSelected}
															onClick={() => field.onChange(value)}
															className={cn(
																"relative flex flex-col items-start gap-3 rounded-2xl border p-4 text-left transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
																isSelected
																	? "border-primary bg-primary/5 ring-2 ring-primary/15"
																	: "border-border bg-card hover:border-primary/40 hover:bg-muted/30",
															)}
														>
															<div className="flex w-full items-center justify-between">
																<div
																	className={cn(
																		"flex size-9 items-center justify-center rounded-xl transition-colors",
																		isSelected
																			? "bg-primary text-primary-foreground"
																			: "bg-muted text-muted-foreground",
																	)}
																>
																	<Icon className="size-4.5" />
																</div>
																{isSelected ? (
																	<TickCircleIcon className="size-4.5 text-primary" />
																) : null}
															</div>
															<div className="flex flex-col gap-0.5">
																<p className="type-label text-foreground">
																	{title}
																</p>
																<p className="type-body-sm text-muted-foreground">
																	{description}
																</p>
															</div>
														</button>
													);
												},
											)}
										</div>
									)}
								/>

								<Field className="pt-1">
									<Button
										type="button"
										className="w-full"
										onClick={handleContinueToStep2}
									>
										Continue
									</Button>
								</Field>
							</FieldGroup>
						</motion.div>
					) : (
						<motion.div
							key="step-2"
							initial={{ opacity: 0, x: 12 }}
							animate={{ opacity: 1, x: 0 }}
							exit={{ opacity: 0, x: 12 }}
							transition={{ duration: 0.2, ease: "easeOut" }}
						>
							<FieldGroup className="gap-4">
								<div className="mb-1 flex flex-col items-start gap-1.5 text-left">
									<h1 className="type-h1">Tell us about yourself</h1>
									<FieldDescription className="type-body-sm">
										{isInviteMode
											? "Complete your profile to accept your workspace invitation."
											: accountType === "ORGANIZATION"
												? "We'll set up your profile, organization, and workspace."
												: "We'll personalize your workspace based on your role."}
									</FieldDescription>
								</div>

								<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
									<Field className="gap-1.5">
										<FieldLabel htmlFor="firstName" className="type-label">
											First Name
										</FieldLabel>
										<Input
											id="firstName"
											type="text"
											placeholder="John"
											autoComplete="given-name"
											aria-invalid={Boolean(form.formState.errors.firstName)}
											{...form.register("firstName")}
										/>
										<FieldErrorMessage
											message={form.formState.errors.firstName?.message}
										/>
									</Field>

									<Field className="gap-1.5">
										<FieldLabel htmlFor="lastName" className="type-label">
											Last Name
										</FieldLabel>
										<Input
											id="lastName"
											type="text"
											placeholder="Doe"
											autoComplete="family-name"
											aria-invalid={Boolean(form.formState.errors.lastName)}
											{...form.register("lastName")}
										/>
										<FieldErrorMessage
											message={form.formState.errors.lastName?.message}
										/>
									</Field>
								</div>

								<Field className="gap-2">
									<FieldLabel className="type-label">Your Role</FieldLabel>
									<Controller
										control={form.control}
										name="jobRole"
										render={({ field }) => (
											<div className="flex flex-wrap gap-2">
												{JOB_ROLES.map((role) => {
													const isSelected = field.value === role.value;
													return (
														<button
															key={role.value}
															type="button"
															aria-pressed={isSelected}
															onClick={() =>
																field.onChange(role.value, {
																	shouldValidate: true,
																})
															}
															className={cn(
																"type-body-sm rounded-full border px-3.5 py-1.5 transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
																isSelected
																	? "border-primary bg-primary/10 font-medium text-primary"
																	: "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
															)}
														>
															{role.label}
														</button>
													);
												})}
											</div>
										)}
									/>
									<FieldErrorMessage
										message={form.formState.errors.jobRole?.message}
									/>
								</Field>

								<Field className="gap-1.5">
									<FieldLabel htmlFor="industry" className="type-label">
										Industry
									</FieldLabel>
									<Controller
										control={form.control}
										name="industry"
										render={({ field }) => {
											const selectedItem =
												INDUSTRIES.find((item) => item.value === field.value) ??
												null;
											return (
												<Combobox
													items={INDUSTRIES}
													itemToStringLabel={(item: IndustryItem) => item.label}
													itemToStringValue={(item: IndustryItem) => item.value}
													value={selectedItem}
													onValueChange={(item: IndustryItem | null) =>
														field.onChange(item?.value ?? "", {
															shouldValidate: true,
														})
													}
												>
													<ComboboxInput
														id="industry"
														placeholder="Search or select your industry"
														showClear={Boolean(field.value)}
														aria-invalid={Boolean(
															form.formState.errors.industry,
														)}
														className="w-full"
													/>
													<ComboboxContent>
														<ComboboxEmpty>No industries found.</ComboboxEmpty>
														<ComboboxList>
															{(item: IndustryItem) => (
																<ComboboxItem key={item.value} value={item}>
																	{item.label}
																</ComboboxItem>
															)}
														</ComboboxList>
													</ComboboxContent>
												</Combobox>
											);
										}}
									/>
									<FieldErrorMessage
										message={form.formState.errors.industry?.message}
									/>
								</Field>

								{!isInviteMode && accountType === "ORGANIZATION" ? (
									<div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
										<Field className="gap-1.5">
											<FieldLabel
												htmlFor="organizationName"
												className="type-label"
											>
												Company Name
											</FieldLabel>
											<Input
												id="organizationName"
												type="text"
												placeholder="Acme Inc."
												autoComplete="organization"
												aria-invalid={Boolean(
													form.formState.errors.organizationName,
												)}
												{...form.register("organizationName")}
											/>
											<FieldErrorMessage
												message={
													form.formState.errors.organizationName?.message
												}
											/>
										</Field>

										<Field className="gap-1.5">
											<FieldLabel
												htmlFor="organizationWebsiteUrl"
												className="type-label"
											>
												Company Website
											</FieldLabel>
											<Controller
												control={form.control}
												name="organizationWebsiteUrl"
												render={({ field }) => (
													<HttpUrlInput
														id="organizationWebsiteUrl"
														placeholder="acme.com"
														autoComplete="url"
														aria-invalid={Boolean(
															form.formState.errors.organizationWebsiteUrl,
														)}
														value={field.value}
														onValueChange={field.onChange}
														onBlur={field.onBlur}
														name={field.name}
														ref={field.ref}
													/>
												)}
											/>
											<FieldErrorMessage
												message={
													form.formState.errors.organizationWebsiteUrl?.message
												}
											/>
										</Field>
									</div>
								) : null}

								<FieldErrorMessage message={apiError} className="text-center" />

								<div
									className={cn(
										"flex items-center gap-3 pt-1",
										isInviteMode ? "justify-end" : "justify-between",
									)}
								>
									{!isInviteMode ? (
										<Button
											type="button"
											variant="outline"
											onClick={() => setStep(1)}
											disabled={onboardingMutation.isPending}
										>
											<ArrowLeftIcon data-icon="inline-start" />
											Back
										</Button>
									) : null}
									<Button type="submit" disabled={onboardingMutation.isPending}>
										{onboardingMutation.isPending
											? "Setting up..."
											: "Complete Setup"}
									</Button>
								</div>
							</FieldGroup>
						</motion.div>
					)}
				</AnimatePresence>
			</form>
		</div>
	);
}

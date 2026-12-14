"use client";

import { ArrowLeft1Icon, ArrowRight1Icon, RefreshIcon } from "@assistra/icons";
import { IconLoader2 } from "@tabler/icons-react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@workspace/ui/components/empty";
import { Skeleton } from "@workspace/ui/components/skeleton";
import {
	Stepper,
	type StepperStepItem,
} from "@workspace/ui/components/stepper";
import { toast } from "@workspace/ui/components/toast";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
	type KeyboardEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import { FormProvider, useForm } from "react-hook-form";
import { PageHeader } from "@/components/page-header";
import { useCurrentUser } from "@/features/auth/hooks";
import { toProductApiError } from "../../errors";
import {
	createDefaultProductFormValues,
	type ProductFormValues,
	productDetailToFormValues,
	productFormResolver,
	stripEmptyFaqs,
	toCreateProductPayload,
	toUpdateProductPayload,
} from "../../form-mapping";
import {
	useCreateProductMutation,
	useProductQuery,
	useUpdateProductMutation,
} from "../../hooks";
import { BasicInformationStep } from "./basic-information-step";
import { ContentMediaStep } from "./content-media-step";
import { FaqsStep } from "./faqs-step";
import { ReviewStep } from "./review-step";
import { VariantsAndCostsStep } from "./variants-costs-step";

interface WizardStepConfig extends StepperStepItem {
	fields: Array<keyof ProductFormValues>;
	render?: (ctx: {
		workspaceId: string | null;
		expandVariantIndex: number | null;
	}) => ReactNode;
}

const WIZARD_STEPS: readonly WizardStepConfig[] = [
	{
		key: "basic-info",
		title: "Basic information",
		description: "Identifiers, channel & image",
		available: true,
		fields: [
			"brandId",
			"productCategoryId",
			"name",
			"upc",
			"asin",
			"fulfillment",
			"salesChannel",
			"links",
			"description",
		],
		render: ({ workspaceId }) => (
			<BasicInformationStep workspaceId={workspaceId} />
		),
	},
	{
		key: "content-media",
		title: "Content & media",
		description: "Copy, A+ modules & keywords",
		available: true,
		fields: ["content"],
		render: () => <ContentMediaStep />,
	},
	{
		key: "variants-costs",
		title: "Product costs & variants",
		description: "SKUs, pricing & margins",
		available: true,
		fields: ["variants"],
		render: ({ workspaceId, expandVariantIndex }) => (
			<VariantsAndCostsStep
				workspaceId={workspaceId}
				expandVariantIndex={expandVariantIndex}
			/>
		),
	},
	{
		key: "seo-llm",
		title: "Search engine / LLM's optimization",
		description: "FAQs & discoverability",
		available: true,
		fields: ["faqs"],
		render: () => <FaqsStep />,
	},
	{
		key: "review",
		title: "Review product",
		description: "Confirm product details",
		available: true,
		fields: [],
		render: ({ workspaceId }) => <ReviewStep workspaceId={workspaceId} />,
	},
];

function findNextAvailableStep(
	steps: readonly WizardStepConfig[],
	fromIndex: number,
): number | null {
	for (let i = fromIndex + 1; i < steps.length; i++) {
		if (steps[i]?.available !== false) return i;
	}
	return null;
}

function findPrevAvailableStep(
	steps: readonly WizardStepConfig[],
	fromIndex: number,
): number | null {
	for (let i = fromIndex - 1; i >= 0; i--) {
		if (steps[i]?.available !== false) return i;
	}
	return null;
}

function getStepIndexByFieldPath(path: string): number {
	if (path === "content" || path.startsWith("content.")) {
		const idx = WIZARD_STEPS.findIndex((s) => s.key === "content-media");
		return Math.max(idx, 0);
	}
	if (path === "variants" || path.startsWith("variants.")) {
		const idx = WIZARD_STEPS.findIndex((s) => s.key === "variants-costs");
		return Math.max(idx, 0);
	}
	if (path === "faqs" || path.startsWith("faqs.")) {
		const idx = WIZARD_STEPS.findIndex((s) => s.key === "seo-llm");
		return Math.max(idx, 0);
	}
	return 0;
}

interface ProductWizardProps {
	mode: "create" | "edit";
	productId?: string;
}

export function ProductWizard({ mode, productId }: ProductWizardProps) {
	const router = useRouter();
	const { data: user, isLoading: isUserLoading } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const productQuery = useProductQuery(
		mode === "edit" ? workspaceId : null,
		mode === "edit" ? (productId ?? null) : null,
	);
	const createMutation = useCreateProductMutation(workspaceId ?? "");
	const updateMutation = useUpdateProductMutation(workspaceId ?? "");

	const [stepIndex, setStepIndex] = useState(0);
	const [expandVariantIndex, setExpandVariantIndex] = useState<number | null>(
		null,
	);
	const [pendingLeaveHref, setPendingLeaveHref] = useState<string | null>(null);
	const hydratedIdRef = useRef<string | null>(null);
	const submittingRef = useRef(false);
	const stepContainerRef = useRef<HTMLDivElement>(null);

	const form = useForm<ProductFormValues>({
		defaultValues: createDefaultProductFormValues(),
		resolver: productFormResolver,
		mode: "onTouched",
	});

	// Pre-fill edit form once the product loads.
	useEffect(() => {
		if (
			mode === "edit" &&
			productQuery.data &&
			hydratedIdRef.current !== productQuery.data.id
		) {
			hydratedIdRef.current = productQuery.data.id;
			form.reset(productDetailToFormValues(productQuery.data));
		}
	}, [mode, productQuery.data, form]);

	const currentStep = WIZARD_STEPS[stepIndex] ?? WIZARD_STEPS[0];
	const nextStepIndex = findNextAvailableStep(WIZARD_STEPS, stepIndex);
	const prevStepIndex = findPrevAvailableStep(WIZARD_STEPS, stepIndex);

	const availableSteps = WIZARD_STEPS.filter((s) => s.available !== false);
	const currentAvailablePos =
		availableSteps.findIndex((s) => s.key === currentStep?.key) + 1;
	const progressPercent = Math.round(
		(Math.max(1, currentAvailablePos) / Math.max(1, availableSteps.length)) *
			100,
	);

	const isSubmitting = createMutation.isPending || updateMutation.isPending;
	const shouldWarnUnsaved = form.formState.isDirty && !isSubmitting;

	// Guard tab close / refresh when dirty.
	useEffect(() => {
		if (!shouldWarnUnsaved) return;
		const handleBeforeUnload = (e: BeforeUnloadEvent) => {
			e.preventDefault();
		};
		window.addEventListener("beforeunload", handleBeforeUnload);
		return () => window.removeEventListener("beforeunload", handleBeforeUnload);
	}, [shouldWarnUnsaved]);

	// Guard in-app <Link> clicks when dirty (browser Back is an accepted exception).
	useEffect(() => {
		if (!shouldWarnUnsaved) return;
		const handleDocClick = (e: MouseEvent) => {
			if (e.defaultPrevented || e.button !== 0) return;
			if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
			const target = e.target;
			if (!(target instanceof Element)) return;
			const anchor = target.closest("a[href]");
			if (!(anchor instanceof HTMLAnchorElement)) return;
			const href = anchor.getAttribute("href");
			if (!href?.startsWith("/") || anchor.target === "_blank") return;
			e.preventDefault();
			e.stopPropagation();
			setPendingLeaveHref(href);
		};
		document.addEventListener("click", handleDocClick, true);
		return () => document.removeEventListener("click", handleDocClick, true);
	}, [shouldWarnUnsaved]);

	const focusFirstInvalid = () => {
		requestAnimationFrame(() => {
			const invalid = stepContainerRef.current?.querySelector<HTMLElement>(
				'[aria-invalid="true"]',
			);
			invalid?.focus();
		});
	};

	const handleNext = async () => {
		if (!currentStep || nextStepIndex === null) return;
		if (currentStep.key === "seo-llm") {
			const currentFaqs = form.getValues("faqs");
			const cleaned = stripEmptyFaqs(currentFaqs);
			if (cleaned.length !== currentFaqs.length) {
				form.setValue("faqs", cleaned, { shouldDirty: true });
			}
		}
		if (currentStep.fields.length > 0) {
			const valid = await form.trigger(currentStep.fields);
			if (!valid) {
				if (currentStep.key === "variants-costs") {
					const varErrors = form.formState.errors.variants;
					if (Array.isArray(varErrors)) {
						const firstBad = varErrors.findIndex(Boolean);
						if (firstBad >= 0) setExpandVariantIndex(firstBad);
					}
				}
				focusFirstInvalid();
				return;
			}
		}
		goToStep(nextStepIndex);
	};

	const goToStep = (targetIndex: number) => {
		setStepIndex(targetIndex);
		requestAnimationFrame(() => {
			stepContainerRef.current?.focus({ preventScroll: true });
			stepContainerRef.current
				?.closest("main")
				?.scrollTo({ top: 0, behavior: "smooth" });
			window.scrollTo({ top: 0, behavior: "smooth" });
		});
	};

	const handleBack = () => {
		if (prevStepIndex === null) return;
		goToStep(prevStepIndex);
	};

	const handleKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
		if (
			e.key === "Enter" &&
			e.target instanceof HTMLElement &&
			e.target.tagName !== "TEXTAREA" &&
			e.target.tagName !== "BUTTON"
		) {
			e.preventDefault();
		}
	};

	const handleCancel = () => {
		if (shouldWarnUnsaved) {
			setPendingLeaveHref("/products");
			return;
		}
		router.push("/products");
	};

	const handleSubmit = async () => {
		if (!workspaceId || submittingRef.current || isSubmitting) return;

		const valid = await form.trigger();
		if (!valid) {
			const errors = form.formState.errors;
			const step0Invalid = WIZARD_STEPS[0]?.fields.some(
				(f) => errors[f] !== undefined,
			);
			const variantsStepIdx = getStepIndexByFieldPath("variants");
			setStepIndex(step0Invalid ? 0 : variantsStepIdx);
			if (!step0Invalid && Array.isArray(errors.variants)) {
				const firstBad = errors.variants.findIndex(Boolean);
				if (firstBad >= 0) setExpandVariantIndex(firstBad);
			}
			focusFirstInvalid();
			return;
		}

		submittingRef.current = true;
		try {
			const values = form.getValues();
			const saved =
				mode === "edit" && productId
					? await updateMutation.mutateAsync({
							id: productId,
							input: toUpdateProductPayload(values),
						})
					: await createMutation.mutateAsync(toCreateProductPayload(values));

			form.reset(values);
			toast.add({
				title: mode === "edit" ? "Product updated" : "Product created",
				type: "success",
			});
			router.push(`/products/${saved.id}/view`);
		} catch (error) {
			const mapped = toProductApiError(error);
			if (mapped.kind === "conflict" && mapped.field === "sku") {
				const variants = form.getValues("variants");
				const conflictIdx = variants.findIndex(
					(v) => v.sku.toLowerCase() === (mapped.sku ?? "").toLowerCase(),
				);
				const targetIdx = Math.max(conflictIdx, 0);
				form.setError(`variants.${targetIdx}.sku`, {
					type: "server",
					message: mapped.userMessage,
				});
				setStepIndex(getStepIndexByFieldPath("variants"));
				setExpandVariantIndex(targetIdx);
				focusFirstInvalid();
			} else if (mapped.kind === "validation") {
				let targetStep = 0;
				for (const issue of mapped.issues) {
					const pathStr = issue.path.join(".");
					if (pathStr === "variants" || pathStr.startsWith("variants.")) {
						targetStep = getStepIndexByFieldPath(pathStr);
						const maybeIdx = issue.path[1];
						if (typeof maybeIdx === "number") {
							setExpandVariantIndex(maybeIdx);
						}
					}
					form.setError(pathStr as never, {
						type: "server",
						message: issue.message,
					});
				}
				setStepIndex(targetStep);
				focusFirstInvalid();
			} else {
				toast.add({
					title: mapped.userMessage,
					type: "error",
				});
			}
		} finally {
			submittingRef.current = false;
		}
	};

	const isEditLoading =
		mode === "edit" &&
		(isUserLoading || (Boolean(workspaceId) && productQuery.isLoading));
	const editError =
		mode === "edit" && productQuery.isError && productQuery.error
			? toProductApiError(productQuery.error)
			: null;

	return (
		<div className="flex flex-col gap-6">
			<PageHeader
				title={mode === "create" ? "Create Product" : "Edit Product"}
			/>

			{!isEditLoading && !editError ? (
				<div className="sticky -top-6 z-10 -mx-6 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-6 py-3">
					<Button type="button" variant="outline" onClick={handleCancel}>
						Cancel
					</Button>

					<div className="flex items-center gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={prevStepIndex === null || isSubmitting}
							onClick={handleBack}
						>
							<ArrowLeft1Icon className="size-4" />
							Back
						</Button>

						{nextStepIndex !== null ? (
							<Button
								type="button"
								disabled={isSubmitting}
								onClick={() => void handleNext()}
							>
								Next step
								<ArrowRight1Icon className="size-4" />
							</Button>
						) : (
							<Button
								type="button"
								disabled={isSubmitting || !workspaceId}
								onClick={() => void handleSubmit()}
							>
								{isSubmitting ? (
									<>
										<IconLoader2 className="size-4 animate-spin" />
										{mode === "edit" ? "Saving…" : "Creating…"}
									</>
								) : mode === "edit" ? (
									"Save changes"
								) : (
									"Create product"
								)}
							</Button>
						)}
					</div>
				</div>
			) : null}

			{isEditLoading ? (
				<Card>
					<CardContent className="flex flex-col gap-4 p-6">
						<Skeleton className="h-6 w-48" />
						<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
							<Skeleton className="h-10 w-full" />
							<Skeleton className="h-10 w-full" />
							<Skeleton className="h-10 w-full md:col-span-2" />
						</div>
					</CardContent>
				</Card>
			) : editError ? (
				<Card>
					<CardContent className="p-6">
						<Empty className="py-12">
							<EmptyHeader>
								<EmptyTitle>
									{editError.kind === "not_found"
										? "Product not found"
										: "Unable to load product"}
								</EmptyTitle>
								<EmptyDescription>{editError.userMessage}</EmptyDescription>
							</EmptyHeader>
							<EmptyContent>
								{editError.kind === "not_found" ? (
									<Button
										nativeButton={false}
										variant="outline"
										render={<Link href="/products" />}
									>
										Back to Products
									</Button>
								) : (
									<Button
										type="button"
										variant="outline"
										onClick={() => void productQuery.refetch()}
									>
										<RefreshIcon className="size-4" />
										Retry
									</Button>
								)}
							</EmptyContent>
						</Empty>
					</CardContent>
				</Card>
			) : (
				<div className="grid grid-cols-1 gap-8 lg:grid-cols-[260px_1fr] lg:items-start">
					<div className="flex flex-col gap-4 lg:sticky lg:top-20">
						<div className="flex flex-col gap-1.5">
							<div className="flex items-center justify-between text-xs text-muted-foreground">
								<span>
									Step {stepIndex + 1} of {WIZARD_STEPS.length}
								</span>
								<span className="tabular-nums">{progressPercent}%</span>
							</div>
							<div
								role="progressbar"
								aria-valuenow={progressPercent}
								aria-valuemin={0}
								aria-valuemax={100}
								className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
							>
								<div
									className="h-full bg-primary transition-all duration-200"
									style={{ width: `${progressPercent}%` }}
								/>
							</div>
						</div>

						<Stepper
							orientation="vertical"
							steps={WIZARD_STEPS}
							currentStepIndex={stepIndex}
							allowFreeNavigation
							onStepSelect={(idx) => {
								const target = WIZARD_STEPS[idx];
								if (target && target.available !== false) {
									goToStep(idx);
								}
							}}
						/>
					</div>

					<FormProvider {...form}>
						<form
							noValidate
							onKeyDown={handleKeyDown}
							onSubmit={(e) => e.preventDefault()}
						>
							<div
								ref={stepContainerRef}
								tabIndex={-1}
								className="outline-none"
							>
								{currentStep?.render?.({
									workspaceId,
									expandVariantIndex,
								})}
							</div>
						</form>
					</FormProvider>
				</div>
			)}

			<AlertDialog
				open={pendingLeaveHref !== null}
				onOpenChange={(open) => {
					if (!open) setPendingLeaveHref(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Leave without saving?</AlertDialogTitle>
						<AlertDialogDescription>
							You have unsaved changes. If you leave now, your changes will be
							lost.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Stay</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								const href = pendingLeaveHref;
								setPendingLeaveHref(null);
								if (href) {
									form.reset(form.getValues());
									router.push(href);
								}
							}}
						>
							Leave
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

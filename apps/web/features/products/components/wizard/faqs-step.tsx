"use client";

import { AddIcon, TrashIcon } from "@assistra/icons";
import { Button } from "@workspace/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@workspace/ui/components/empty";
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { Textarea } from "@workspace/ui/components/textarea";
import { useRef } from "react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import type { ProductFormValues } from "../../form-mapping";

export function FaqsStep() {
	const {
		control,
		register,
		formState: { errors },
	} = useFormContext<ProductFormValues>();

	const { fields, append, remove } = useFieldArray({
		control,
		name: "faqs",
		keyName: "rhfKey",
	});

	const watchedFaqs = useWatch({ control, name: "faqs" }) ?? [];
	const addButtonRef = useRef<HTMLButtonElement>(null);

	const handleAdd = () => {
		if (fields.length >= 20) return;
		const nextIndex = fields.length;
		append({ question: "", answer: "" });
		requestAnimationFrame(() => {
			document.getElementById(`faq-${nextIndex}-question`)?.focus();
		});
	};

	const handleRemove = (index: number) => {
		const remainingCount = fields.length - 1;
		remove(index);
		requestAnimationFrame(() => {
			if (remainingCount <= 0) {
				addButtonRef.current?.focus();
				return;
			}
			const targetIndex = Math.min(index, remainingCount - 1);
			document.getElementById(`faq-${targetIndex}-question`)?.focus();
		});
	};

	if (fields.length === 0) {
		return (
			<Empty className="py-12">
				<EmptyHeader>
					<EmptyTitle>No FAQs added</EmptyTitle>
					<EmptyDescription>
						FAQs are optional. Add common customer questions and answers to help
						search engines and shoppers understand this product.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Button ref={addButtonRef} type="button" onClick={handleAdd}>
						<AddIcon className="size-4" />
						Add FAQ
					</Button>
				</EmptyContent>
			</Empty>
		);
	}

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-sm text-muted-foreground">
					{fields.length} of 20 FAQs (optional)
				</p>
				<Button
					ref={addButtonRef}
					type="button"
					variant="outline"
					size="sm"
					disabled={fields.length >= 20}
					onClick={handleAdd}
				>
					<AddIcon className="size-4" />
					Add FAQ
				</Button>
			</div>

			<div className="flex flex-col gap-4">
				{fields.map((field, index) => {
					const faqError = Array.isArray(errors.faqs)
						? errors.faqs[index]
						: undefined;
					const questionVal = watchedFaqs[index]?.question ?? "";
					const answerVal = watchedFaqs[index]?.answer ?? "";

					return (
						<div
							key={field.rhfKey}
							className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4"
						>
							<div className="flex items-center justify-between gap-2">
								<span className="text-xs font-semibold text-muted-foreground">
									FAQ #{index + 1}
								</span>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label={`Remove FAQ ${index + 1}`}
									onClick={() => handleRemove(index)}
								>
									<TrashIcon className="size-3.5" />
								</Button>
							</div>

							<Field data-invalid={Boolean(faqError?.question)}>
								<div className="flex items-center justify-between gap-2">
									<FieldLabel htmlFor={`faq-${index}-question`}>
										Question <span className="text-destructive">*</span>
									</FieldLabel>
									<span className="text-xs tabular-nums text-muted-foreground">
										{questionVal.length} / 300
									</span>
								</div>
								<Input
									id={`faq-${index}-question`}
									maxLength={300}
									placeholder="e.g. Is this mouse compatible with macOS?"
									aria-invalid={Boolean(faqError?.question)}
									{...register(`faqs.${index}.question`)}
								/>
								<FieldError errors={[faqError?.question]} />
							</Field>

							<Field data-invalid={Boolean(faqError?.answer)}>
								<div className="flex items-center justify-between gap-2">
									<FieldLabel htmlFor={`faq-${index}-answer`}>
										Answer <span className="text-destructive">*</span>
									</FieldLabel>
									<span className="text-xs tabular-nums text-muted-foreground">
										{answerVal.length} / 2000
									</span>
								</div>
								<Textarea
									id={`faq-${index}-answer`}
									rows={3}
									maxLength={2000}
									placeholder="Write a clear plain-text answer…"
									aria-invalid={Boolean(faqError?.answer)}
									{...register(`faqs.${index}.answer`)}
								/>
								<FieldError errors={[faqError?.answer]} />
							</Field>
						</div>
					);
				})}
			</div>
		</div>
	);
}

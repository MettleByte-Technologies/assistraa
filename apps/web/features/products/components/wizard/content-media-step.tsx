"use client";

import { IconDownload, IconPlus, IconUpload, IconX } from "@tabler/icons-react";
import {
	analyzeKeywordsCsv,
	KEYWORDS_CSV_MAX_BYTES,
	KEYWORDS_CSV_TEMPLATE,
	type KeywordsCsvImportSummary,
	PRODUCT_CONTENT_LIMITS,
	productKeywordSchema,
} from "@workspace/shared";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { Textarea } from "@workspace/ui/components/textarea";
import { type ChangeEvent, type KeyboardEvent, useRef, useState } from "react";
import { Controller, useFormContext, useWatch } from "react-hook-form";
import type { ProductFormValues } from "../../form-mapping";
import { LazyRichTextEditor } from "../lazy-rich-text-editor";

export function ContentMediaStep() {
	const {
		control,
		register,
		setValue,
		formState: { errors },
	} = useFormContext<ProductFormValues>();

	const keywords =
		useWatch({ control, name: "content.keywords" }) ?? ([] as string[]);
	const descriptionVal =
		useWatch({ control, name: "content.description" }) ?? "";

	const [keywordInput, setKeywordInput] = useState("");
	const [keywordInputError, setKeywordInputError] = useState<string | null>(
		null,
	);
	const [csvError, setCsvError] = useState<string | null>(null);
	const [csvSummary, setCsvSummary] = useState<KeywordsCsvImportSummary | null>(
		null,
	);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const contentErrors = errors.content;

	const commitKeywordTokens = (rawText: string) => {
		const parts = rawText
			.split(",")
			.map((p) => p.trim())
			.filter((p) => p.length > 0);

		if (parts.length === 0) return;

		const next = [...keywords];
		const seen = new Set(next.map((k) => k.toLowerCase()));
		const rejected: string[] = [];

		for (const part of parts) {
			const parsed = productKeywordSchema.safeParse(part);
			if (!parsed.success) {
				rejected.push(
					parsed.error.issues[0]?.message ?? `"${part}" is invalid`,
				);
				continue;
			}
			const clean = parsed.data;
			if (seen.has(clean.toLowerCase())) {
				continue;
			}
			if (next.length >= PRODUCT_CONTENT_LIMITS.keywordsMaxCount) {
				rejected.push(
					`Maximum ${PRODUCT_CONTENT_LIMITS.keywordsMaxCount} keywords reached`,
				);
				break;
			}
			seen.add(clean.toLowerCase());
			next.push(clean);
		}

		if (next.length !== keywords.length) {
			setValue("content.keywords", next, {
				shouldDirty: true,
				shouldValidate: true,
			});
		}

		if (rejected.length > 0) {
			setKeywordInputError(rejected[0] ?? "Invalid keyword");
		} else {
			setKeywordInputError(null);
			setKeywordInput("");
		}
	};

	const handleKeywordKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "Enter") {
			e.preventDefault();
			e.stopPropagation();
			commitKeywordTokens(keywordInput);
		}
	};

	const handleKeywordChange = (value: string) => {
		setKeywordInputError(null);
		if (value.includes(",")) {
			const segments = value.split(",");
			const complete = segments.slice(0, -1).join(",");
			const trailing = segments[segments.length - 1] ?? "";
			commitKeywordTokens(complete);
			setKeywordInput(trailing);
			return;
		}
		setKeywordInput(value);
	};

	const handleRemoveKeyword = (index: number) => {
		const next = keywords.filter((_, i) => i !== index);
		setValue("content.keywords", next, {
			shouldDirty: true,
			shouldValidate: true,
		});
	};

	const handleDownloadTemplate = () => {
		const blob = new Blob([KEYWORDS_CSV_TEMPLATE], {
			type: "text/csv;charset=utf-8",
		});
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = "keywords-template.csv";
		anchor.click();
		URL.revokeObjectURL(url);
	};

	const handleCsvFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) return;

		setCsvError(null);

		if (!file.name.toLowerCase().endsWith(".csv")) {
			setCsvError("Please select a .csv file.");
			return;
		}

		if (file.size > KEYWORDS_CSV_MAX_BYTES) {
			setCsvError("CSV file must be 200 KB or smaller.");
			return;
		}

		const text = await file.text();
		const summary = analyzeKeywordsCsv(text, keywords);
		if (summary.totalRows === 0) {
			setCsvError("The CSV file is empty or has no keyword rows.");
			return;
		}
		setCsvSummary(summary);
	};

	const handleApplyCsvImport = () => {
		if (!csvSummary) return;
		if (csvSummary.toAdd.length > 0) {
			setValue("content.keywords", [...keywords, ...csvSummary.toAdd], {
				shouldDirty: true,
				shouldValidate: true,
			});
		}
		setCsvSummary(null);
	};

	return (
		<div className="flex flex-col gap-6">
			<div>
				<h2 className="text-base font-semibold text-foreground">
					Content &amp; media
				</h2>
				<p className="mt-0.5 text-xs text-muted-foreground">
					Add formatted listing copy, A+ text content, and search keywords. All
					fields are optional.
				</p>
			</div>

			<div className="flex flex-col gap-2">
				<Label id="content-title-label" htmlFor="content-title-editor">
					Product title
				</Label>
				<Controller
					control={control}
					name="content.title"
					render={({ field }) => (
						<LazyRichTextEditor
							id="content-title-editor"
							aria-labelledby="content-title-label"
							aria-invalid={Boolean(contentErrors?.title)}
							variant="inline"
							value={field.value}
							onChange={field.onChange}
							onBlur={field.onBlur}
							maxLength={PRODUCT_CONTENT_LIMITS.titleVisibleMax}
						/>
					)}
				/>
				{contentErrors?.title?.message ? (
					<p className="text-xs text-destructive">
						{contentErrors.title.message}
					</p>
				) : null}
			</div>

			<div className="flex flex-col gap-2">
				<Label id="content-subtitle-label" htmlFor="content-subtitle-editor">
					Product subtitle
				</Label>
				<Controller
					control={control}
					name="content.subtitle"
					render={({ field }) => (
						<LazyRichTextEditor
							id="content-subtitle-editor"
							aria-labelledby="content-subtitle-label"
							aria-invalid={Boolean(contentErrors?.subtitle)}
							variant="inline"
							value={field.value}
							onChange={field.onChange}
							onBlur={field.onBlur}
							maxLength={PRODUCT_CONTENT_LIMITS.subtitleVisibleMax}
						/>
					)}
				/>
				{contentErrors?.subtitle?.message ? (
					<p className="text-xs text-destructive">
						{contentErrors.subtitle.message}
					</p>
				) : null}
			</div>

			<div className="flex flex-col gap-2">
				<Label id="content-about-label" htmlFor="content-about-editor">
					About product
				</Label>
				<Controller
					control={control}
					name="content.about"
					render={({ field }) => (
						<LazyRichTextEditor
							id="content-about-editor"
							aria-labelledby="content-about-label"
							aria-invalid={Boolean(contentErrors?.about)}
							variant="full"
							value={field.value}
							onChange={field.onChange}
							onBlur={field.onBlur}
							maxLength={PRODUCT_CONTENT_LIMITS.richVisibleMax}
						/>
					)}
				/>
				{contentErrors?.about?.message ? (
					<p className="text-xs text-destructive">
						{contentErrors.about.message}
					</p>
				) : null}
			</div>

			<div className="flex flex-col gap-2">
				<div className="flex items-center justify-between gap-2">
					<Label htmlFor="content-description-textarea">
						Product description
					</Label>
					<span className="text-xs tabular-nums text-muted-foreground">
						{descriptionVal.length} / {PRODUCT_CONTENT_LIMITS.richVisibleMax}
					</span>
				</div>
				<Textarea
					id="content-description-textarea"
					rows={5}
					maxLength={PRODUCT_CONTENT_LIMITS.richVisibleMax}
					placeholder="Describe the product features, materials, and benefits..."
					aria-invalid={Boolean(contentErrors?.description)}
					{...register("content.description")}
				/>
				{contentErrors?.description?.message ? (
					<p className="text-xs text-destructive">
						{contentErrors.description.message}
					</p>
				) : null}
			</div>

			<div className="flex flex-col gap-2.5">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<Label htmlFor="content-keywords-input">AI keywords</Label>
					<div className="flex items-center gap-2">
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={handleDownloadTemplate}
						>
							<IconDownload className="size-3.5" />
							Download template
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => fileInputRef.current?.click()}
							disabled={
								keywords.length >= PRODUCT_CONTENT_LIMITS.keywordsMaxCount
							}
						>
							<IconUpload className="size-3.5" />
							Import CSV
						</Button>
						<input
							ref={fileInputRef}
							type="file"
							accept=".csv,text/csv"
							className="hidden"
							onChange={handleCsvFileChange}
						/>
					</div>
				</div>

				<div className="flex items-center gap-2">
					<Input
						id="content-keywords-input"
						value={keywordInput}
						onChange={(e) => handleKeywordChange(e.target.value)}
						onKeyDown={handleKeywordKeyDown}
						placeholder="Type a keyword and press Enter or separate with commas"
						disabled={
							keywords.length >= PRODUCT_CONTENT_LIMITS.keywordsMaxCount
						}
						aria-invalid={Boolean(keywordInputError || contentErrors?.keywords)}
					/>
					<Button
						type="button"
						variant="outline"
						onClick={() => commitKeywordTokens(keywordInput)}
						disabled={
							keywordInput.trim().length === 0 ||
							keywords.length >= PRODUCT_CONTENT_LIMITS.keywordsMaxCount
						}
					>
						<IconPlus className="size-4" />
						Add
					</Button>
				</div>

				<div className="flex items-center justify-between text-xs text-muted-foreground">
					<span>
						Press Enter or use commas to add multiple keywords (max 80 chars
						each).
					</span>
					<span className="tabular-nums">
						{keywords.length} of {PRODUCT_CONTENT_LIMITS.keywordsMaxCount}
					</span>
				</div>

				{keywordInputError ? (
					<p className="text-xs text-destructive">{keywordInputError}</p>
				) : null}
				{csvError ? (
					<p className="text-xs text-destructive">{csvError}</p>
				) : null}
				{contentErrors?.keywords?.message ? (
					<p className="text-xs text-destructive">
						{contentErrors.keywords.message}
					</p>
				) : null}

				{keywords.length > 0 ? (
					<div className="flex flex-wrap gap-1.5 pt-1">
						{keywords.map((kw, index) => (
							<Badge
								key={kw.toLowerCase()}
								variant="neutral"
								shape="pill"
								size="md"
								className="gap-1.5 pr-1.5 text-foreground"
							>
								<span>{kw}</span>
								<button
									type="button"
									aria-label={`Remove keyword ${kw}`}
									onClick={() => handleRemoveKeyword(index)}
									className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
								>
									<IconX className="size-3" />
								</button>
							</Badge>
						))}
					</div>
				) : null}
			</div>

			<div className="flex flex-col gap-2">
				<Label id="content-aplus-label" htmlFor="content-aplus-editor">
					Product A+ content
				</Label>
				<Controller
					control={control}
					name="content.aplusContent"
					render={({ field }) => (
						<LazyRichTextEditor
							id="content-aplus-editor"
							aria-labelledby="content-aplus-label"
							aria-invalid={Boolean(contentErrors?.aplusContent)}
							variant="full"
							value={field.value}
							onChange={field.onChange}
							onBlur={field.onBlur}
							maxLength={PRODUCT_CONTENT_LIMITS.richVisibleMax}
						/>
					)}
				/>
				{contentErrors?.aplusContent?.message ? (
					<p className="text-xs text-destructive">
						{contentErrors.aplusContent.message}
					</p>
				) : null}
			</div>

			<Dialog
				open={csvSummary !== null}
				onOpenChange={(open) => {
					if (!open) setCsvSummary(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>CSV import summary</DialogTitle>
						<DialogDescription>
							Review the parsed keywords before merging them with your current
							list.
						</DialogDescription>
					</DialogHeader>
					{csvSummary ? (
						<dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm">
							<div>
								<dt className="text-xs text-muted-foreground">Ready to add</dt>
								<dd className="font-semibold text-foreground tabular-nums">
									{csvSummary.addedCount}
								</dd>
							</div>
							<div>
								<dt className="text-xs text-muted-foreground">
									Duplicates skipped
								</dt>
								<dd className="font-semibold text-foreground tabular-nums">
									{csvSummary.duplicatesSkipped}
								</dd>
							</div>
							<div>
								<dt className="text-xs text-muted-foreground">
									Invalid / too long skipped
								</dt>
								<dd className="font-semibold text-foreground tabular-nums">
									{csvSummary.invalidSkipped}
								</dd>
							</div>
							<div>
								<dt className="text-xs text-muted-foreground">
									Over 100 limit skipped
								</dt>
								<dd className="font-semibold text-foreground tabular-nums">
									{csvSummary.overLimitSkipped}
								</dd>
							</div>
						</dl>
					) : null}
					<DialogFooter className="gap-2">
						<Button
							type="button"
							variant="ghost"
							onClick={() => setCsvSummary(null)}
						>
							Cancel
						</Button>
						<Button
							type="button"
							onClick={handleApplyCsvImport}
							disabled={!csvSummary || csvSummary.addedCount === 0}
						>
							Apply ({csvSummary?.addedCount ?? 0})
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}

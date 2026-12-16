"use client";

import {
	IconDownload,
	IconFileSpreadsheet,
	IconUpload,
} from "@tabler/icons-react";
import {
	type CsvPreviewResult,
	detectCsvProblems,
	type ImportTargetField,
	parseCsvPreview,
	REPORT_IMPORT_LIMITS,
	REPORT_IMPORT_TARGET_FIELDS,
	REPORT_MAX_IMPORT_COLUMNS,
	type ReportImportMapping,
	reportImportMappingSchema,
	suggestImportMapping,
} from "@workspace/shared";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@workspace/ui/components/alert";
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@workspace/ui/components/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import { useCallback, useMemo, useRef, useState } from "react";
import { REPORT_IMPORT_FIELD_META } from "../labels";

const PREVIEW_BYTES = 65_536;
const REQUIRED_FIELDS: readonly ImportTargetField[] =
	REPORT_IMPORT_TARGET_FIELDS.filter(
		(f) => REPORT_IMPORT_FIELD_META[f].required,
	);

export interface SelectedCsvPayload {
	file: File;
	mapping: ReportImportMapping;
	mappedCount: number;
}

interface ReportUploadDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onUploadNow: (payload: SelectedCsvPayload) => Promise<void>;
	onSaveSelection?: (payload: SelectedCsvPayload) => void;
	isSubmitting?: boolean;
	submitError?: string | null;
}

function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ReportUploadDialog({
	open,
	onOpenChange,
	onUploadNow,
	onSaveSelection,
	isSubmitting = false,
	submitError = null,
}: ReportUploadDialogProps) {
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [panel, setPanel] = useState<"choose" | "map">("choose");
	const [isDragging, setIsDragging] = useState(false);
	const [fileError, setFileError] = useState<string | null>(null);
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [preview, setPreview] = useState<CsvPreviewResult | null>(null);
	const [mapping, setMapping] = useState<
		Partial<Record<ImportTargetField, number>>
	>({});
	const [autoMappedFields, setAutoMappedFields] = useState<
		Set<ImportTargetField>
	>(new Set());
	const [mappingError, setMappingError] = useState<string | null>(null);
	const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

	const resetDialogState = useCallback(() => {
		setPanel("choose");
		setIsDragging(false);
		setFileError(null);
		setSelectedFile(null);
		setPreview(null);
		setMapping({});
		setAutoMappedFields(new Set());
		setMappingError(null);
		setDiscardConfirmOpen(false);
	}, []);

	const handleRequestClose = useCallback(() => {
		if (isSubmitting) return;
		if (selectedFile && panel === "map") {
			setDiscardConfirmOpen(true);
			return;
		}
		resetDialogState();
		onOpenChange(false);
	}, [isSubmitting, onOpenChange, panel, resetDialogState, selectedFile]);

	const handleConfirmDiscard = () => {
		if (selectedFile && preview) {
			const parsed = reportImportMappingSchema.safeParse(mapping);
			if (parsed.success && onSaveSelection) {
				onSaveSelection({
					file: selectedFile,
					mapping: parsed.data,
					mappedCount: Object.values(parsed.data).filter((v) => v !== undefined)
						.length,
				});
			}
		}
		setDiscardConfirmOpen(false);
		resetDialogState();
		onOpenChange(false);
	};

	const processFile = async (file: File) => {
		setFileError(null);
		setMappingError(null);

		if (!file.name.toLowerCase().endsWith(".csv")) {
			setFileError("Only .csv files are supported. Please choose a CSV file.");
			return;
		}
		if (file.size === 0) {
			setFileError("This CSV file is empty.");
			return;
		}
		if (file.size > REPORT_IMPORT_LIMITS.maxFileBytes) {
			setFileError(
				"This file exceeds the 50 MB limit. Please split or trim it and try again.",
			);
			return;
		}

		try {
			const sliceBuffer = await file.slice(0, PREVIEW_BYTES).arrayBuffer();
			const bytes = new Uint8Array(sliceBuffer);
			const problem = detectCsvProblems(bytes);
			if (problem === "empty") {
				setFileError("This CSV file is empty.");
				return;
			}
			if (problem === "utf16") {
				setFileError(
					"UTF-16 encoding is not supported. Please export the file as UTF-8 CSV.",
				);
				return;
			}
			if (problem === "nul_bytes") {
				setFileError(
					"This file contains binary NUL bytes and cannot be imported as UTF-8 CSV.",
				);
				return;
			}

			const decoded = new TextDecoder("utf-8").decode(bytes);
			const parsedPreview = parseCsvPreview(decoded, 3, {
				isChunkTruncated: file.size > PREVIEW_BYTES,
			});

			if (parsedPreview.header.length === 0) {
				setFileError("No header row was found in this CSV file.");
				return;
			}
			if (parsedPreview.header.length > REPORT_MAX_IMPORT_COLUMNS) {
				setFileError(
					`This CSV has ${parsedPreview.header.length} columns. The maximum supported is ${REPORT_MAX_IMPORT_COLUMNS} columns.`,
				);
				return;
			}

			const suggested = suggestImportMapping(parsedPreview.header);
			setSelectedFile(file);
			setPreview(parsedPreview);
			setMapping(suggested);
			setAutoMappedFields(
				new Set(
					(Object.keys(suggested) as ImportTargetField[]).filter(
						(k) => suggested[k] !== undefined,
					),
				),
			);
			setPanel("map");
		} catch {
			setFileError("Could not read the selected file. Please try again.");
		}
	};

	const headerOptions = useMemo(
		() =>
			(preview?.header ?? []).map((colHeader, idx) => ({
				key: `col-${idx}-${colHeader}`,
				idx,
				label: colHeader || `Column ${idx + 1}`,
			})),
		[preview?.header],
	);

	const usedColumnIndexes = useMemo(() => {
		const used = new Map<number, ImportTargetField>();
		for (const field of REPORT_IMPORT_TARGET_FIELDS) {
			const idx = mapping[field];
			if (idx !== undefined) {
				used.set(idx, field);
			}
		}
		return used;
	}, [mapping]);

	const requiredMappedCount = useMemo(
		() => REQUIRED_FIELDS.filter((f) => mapping[f] !== undefined).length,
		[mapping],
	);

	const allRequiredMapped = requiredMappedCount === REQUIRED_FIELDS.length;

	const handleColumnChange = (field: ImportTargetField, rawVal: string) => {
		setMappingError(null);
		setMapping((prev) => {
			const next = { ...prev };
			if (rawVal === "NONE") {
				delete next[field];
			} else {
				next[field] = Number(rawVal);
			}
			return next;
		});
	};

	const handleSubmitUpload = async () => {
		if (!selectedFile) return;
		const parsed = reportImportMappingSchema.safeParse(mapping);
		if (!parsed.success) {
			setMappingError("Please map all 5 required fields using unique columns.");
			return;
		}
		const mappedCount = Object.values(parsed.data).filter(
			(v) => v !== undefined,
		).length;
		await onUploadNow({
			file: selectedFile,
			mapping: parsed.data,
			mappedCount,
		});
	};

	return (
		<>
			<Dialog
				open={open}
				onOpenChange={(nextOpen) => {
					if (!nextOpen) {
						handleRequestClose();
					} else {
						onOpenChange(true);
					}
				}}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
					<DialogHeader>
						<DialogTitle>
							{panel === "choose" ? "Upload CSV file" : "Map CSV columns"}
						</DialogTitle>
						<DialogDescription>
							{panel === "choose"
								? "Choose a UTF-8 comma-separated CSV file (max 50 MB and 200,000 rows)."
								: `${selectedFile?.name ?? ""} (${formatBytes(selectedFile?.size ?? 0)}) — ${requiredMappedCount} of ${REQUIRED_FIELDS.length} required fields mapped.`}
						</DialogDescription>
					</DialogHeader>

					{panel === "choose" ? (
						<div className="flex flex-col gap-4">
							<input
								ref={fileInputRef}
								type="file"
								accept=".csv,text/csv"
								className="sr-only"
								aria-label="Choose CSV file"
								onChange={(e) => {
									const file = e.target.files?.[0];
									if (file) {
										void processFile(file);
									}
									e.target.value = "";
								}}
							/>

							<button
								type="button"
								onClick={() => fileInputRef.current?.click()}
								onDragOver={(e) => {
									e.preventDefault();
									setIsDragging(true);
								}}
								onDragLeave={() => setIsDragging(false)}
								onDrop={(e) => {
									e.preventDefault();
									setIsDragging(false);
									const file = e.dataTransfer.files?.[0];
									if (file) {
										void processFile(file);
									}
								}}
								className={cn(
									"flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
									isDragging
										? "border-primary bg-primary/5"
										: "border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/40",
								)}
							>
								<div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
									<IconUpload className="size-6" aria-hidden="true" />
								</div>
								<div className="flex flex-col gap-1">
									<span className="text-sm font-medium text-foreground">
										Drop your CSV file here, or click to browse
									</span>
									<span className="text-xs text-muted-foreground">
										UTF-8 comma-separated .csv • Up to 50 MB • Up to 200,000
										rows
									</span>
								</div>
							</button>

							{fileError ? (
								<Alert variant="destructive">
									<AlertTitle>Cannot use this file</AlertTitle>
									<AlertDescription>{fileError}</AlertDescription>
								</Alert>
							) : null}

							<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
								<span>Need a template with the expected 14 columns?</span>
								<a
									href="/samples/report-import-sample.csv"
									download="report-import-sample.csv"
									className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
								>
									<IconDownload className="size-3.5" aria-hidden="true" />
									Download sample file
								</a>
							</div>
						</div>
					) : (
						<div className="flex flex-col gap-4">
							<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-4 py-2.5 text-xs">
								<span className="inline-flex items-center gap-2 font-medium text-foreground">
									<IconFileSpreadsheet
										className="size-4 text-primary"
										aria-hidden="true"
									/>
									{preview?.header.length ?? 0} columns detected
								</span>
								<span className="font-medium text-muted-foreground tabular-nums">
									{requiredMappedCount} of {REQUIRED_FIELDS.length} required
									fields mapped
								</span>
							</div>

							<div className="overflow-x-auto rounded-xl border border-border">
								<Table>
									<TableHeader>
										<TableRow className="bg-muted/50 hover:bg-muted/50">
											<TableHead className="min-w-[180px]">Field</TableHead>
											<TableHead className="min-w-[220px]">
												CSV Column
											</TableHead>
											<TableHead className="min-w-[260px]">
												Sample Values (first 3 rows)
											</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{REPORT_IMPORT_TARGET_FIELDS.map((field) => {
											const meta = REPORT_IMPORT_FIELD_META[field];
											const mappedIdx = mapping[field];
											const isAuto =
												mappedIdx !== undefined && autoMappedFields.has(field);
											const samples =
												mappedIdx !== undefined && preview
													? preview.rows.map((r) => r[mappedIdx] ?? "")
													: [];

											return (
												<TableRow key={field}>
													<TableCell className="align-middle">
														<div className="flex flex-wrap items-center gap-2">
															<span className="font-medium text-foreground">
																{meta.label}
															</span>
															{meta.required ? (
																<Badge
																	variant="secondary"
																	className="text-[10px]"
																>
																	Required
																</Badge>
															) : null}
															{isAuto ? (
																<Badge
																	variant="outline"
																	className="text-[10px] text-primary"
																>
																	Auto-mapped
																</Badge>
															) : null}
														</div>
													</TableCell>
													<TableCell className="align-middle">
														<Select
															value={
																mappedIdx !== undefined
																	? String(mappedIdx)
																	: "NONE"
															}
															onValueChange={(val) => {
																if (val !== null) {
																	handleColumnChange(field, val);
																}
															}}
														>
															<SelectTrigger
																aria-label={`Map ${meta.label}`}
																className="w-full"
															>
																<SelectValue>
																	{mappedIdx !== undefined
																		? (preview?.header[mappedIdx] ??
																			`Column ${mappedIdx + 1}`)
																		: meta.required
																			? "Select column..."
																			: "Not mapped"}
																</SelectValue>
															</SelectTrigger>
															<SelectContent>
																{!meta.required ? (
																	<SelectItem value="NONE">
																		Not mapped
																	</SelectItem>
																) : null}
																{headerOptions.map((opt) => {
																	const takenBy = usedColumnIndexes.get(
																		opt.idx,
																	);
																	const isDisabled =
																		takenBy !== undefined && takenBy !== field;
																	return (
																		<SelectItem
																			key={opt.key}
																			value={String(opt.idx)}
																			disabled={isDisabled}
																		>
																			{opt.label}
																			{isDisabled
																				? ` (${REPORT_IMPORT_FIELD_META[takenBy].label})`
																				: ""}
																		</SelectItem>
																	);
																})}
															</SelectContent>
														</Select>
													</TableCell>
													<TableCell className="align-middle">
														{mappedIdx !== undefined && samples.length > 0 ? (
															<div className="flex flex-wrap gap-1.5">
																{samples
																	.map((val, rowNum) => ({
																		key: `${field}-r${rowNum}`,
																		val,
																	}))
																	.map((item) => (
																		<span
																			key={item.key}
																			className="max-w-[140px] truncate rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground"
																			title={item.val}
																		>
																			{item.val === "" ? "—" : item.val}
																		</span>
																	))}
															</div>
														) : (
															<span className="text-xs text-muted-foreground">
																—
															</span>
														)}
													</TableCell>
												</TableRow>
											);
										})}
									</TableBody>
								</Table>
							</div>

							{mappingError || submitError ? (
								<Alert variant="destructive">
									<AlertTitle>Cannot start upload</AlertTitle>
									<AlertDescription>
										{submitError ?? mappingError}
									</AlertDescription>
								</Alert>
							) : null}
						</div>
					)}

					<DialogFooter className="gap-2 sm:justify-between">
						<div>
							{panel === "map" ? (
								<Button
									type="button"
									variant="outline"
									disabled={isSubmitting}
									onClick={() => {
										setPanel("choose");
										setMappingError(null);
									}}
								>
									Back
								</Button>
							) : null}
						</div>
						<div className="flex items-center gap-2">
							<Button
								type="button"
								variant="ghost"
								disabled={isSubmitting}
								onClick={handleRequestClose}
							>
								Cancel
							</Button>
							{panel === "map" ? (
								<Button
									type="button"
									disabled={!allRequiredMapped || isSubmitting}
									onClick={() => void handleSubmitUpload()}
								>
									{isSubmitting ? "Starting upload..." : "Upload Now"}
								</Button>
							) : null}
						</div>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<AlertDialog
				open={discardConfirmOpen}
				onOpenChange={setDiscardConfirmOpen}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Discard column mapping?</AlertDialogTitle>
						<AlertDialogDescription>
							You have selected a CSV file and mapped columns. Closing now will
							not start the upload yet.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Keep editing</AlertDialogCancel>
						<AlertDialogAction onClick={handleConfirmDiscard}>
							Close dialog
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

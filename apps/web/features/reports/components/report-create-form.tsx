"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { IconFileSpreadsheet, IconUpload } from "@tabler/icons-react";
import {
	type CreateReportInput,
	createReportSchema,
	type ReportDto,
	type ReportImportDto,
	SALES_CHANNELS,
	type SalesChannel,
} from "@workspace/shared";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@workspace/ui/components/alert";
import { Button } from "@workspace/ui/components/button";
import { DatePicker } from "@workspace/ui/components/date-picker";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { cn } from "@workspace/ui/lib/utils";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { NavTabs, type NavTabValueItem } from "@/components/nav-tabs";
import { useCurrentUser } from "@/features/auth/hooks";
import { ApiError } from "@/lib/axios";
import { getReportImport } from "../api";
import { toReportApiError } from "../errors";
import {
	useCreateReportImportMutation,
	useCreateReportMutation,
} from "../hooks";
import { REPORT_CHANNEL_LABELS } from "../labels";
import { startUploadSession } from "../upload-session";
import {
	ReportUploadDialog,
	type SelectedCsvPayload,
} from "./report-upload-dialog";

interface ReportCreateFormProps {
	lockedReport?: ReportDto;
	previousImportId?: string;
}

function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function waitForOldImportSettled(
	workspaceId: string,
	reportId: string,
	importId: string,
	maxWaitMs = 5_000,
): Promise<boolean> {
	const deadline = Date.now() + maxWaitMs;
	while (Date.now() < deadline) {
		try {
			const dto = await getReportImport(workspaceId, reportId, importId);
			if (dto.status === "FAILED" || dto.status === "CANCELLED") {
				return true;
			}
		} catch {
			return false;
		}
		await new Promise((resolve) => setTimeout(resolve, 400));
	}
	return false;
}

export function ReportCreateForm({
	lockedReport,
	previousImportId,
}: ReportCreateFormProps) {
	const router = useRouter();
	const { data: user } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? "";

	const nameId = useId();
	const fromId = useId();
	const toId = useId();

	const isLocked = Boolean(lockedReport);
	const createdReportIdRef = useRef<string | null>(lockedReport?.id ?? null);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [selectedPayload, setSelectedPayload] =
		useState<SelectedCsvPayload | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);

	const createReportMutation = useCreateReportMutation(workspaceId);
	const createImportMutation = useCreateReportImportMutation(workspaceId);

	const {
		register,
		watch,
		setValue,
		trigger,
		getValues,
		formState: { errors },
	} = useForm<CreateReportInput>({
		resolver: zodResolver(createReportSchema),
		defaultValues: {
			name: lockedReport?.name ?? "",
			salesChannel: lockedReport?.salesChannel ?? "AMAZON",
			dateFrom: lockedReport?.dateFrom ?? "",
			dateTo: lockedReport?.dateTo ?? "",
		},
	});

	const selectedChannel = watch("salesChannel");
	const dateFrom = watch("dateFrom");
	const dateTo = watch("dateTo");

	const channelTabs = useMemo<readonly NavTabValueItem<SalesChannel>[]>(
		() =>
			SALES_CHANNELS.map((channel) => ({
				label: REPORT_CHANNEL_LABELS[channel],
				value: channel,
			})),
		[],
	);

	const handleOpenUploadDialog = async () => {
		setSubmitError(null);
		if (!isLocked) {
			const valid = await trigger();
			if (!valid) return;
		}
		setDialogOpen(true);
	};

	const handleUploadNow = async (payload: SelectedCsvPayload) => {
		if (!workspaceId) return;
		setSelectedPayload(payload);
		setSubmitError(null);
		setIsSubmitting(true);

		try {
			let reportId = createdReportIdRef.current;
			if (!reportId) {
				const values = getValues();
				const parsed = createReportSchema.parse(values);
				const report = await createReportMutation.mutateAsync(parsed);
				reportId = report.id;
				createdReportIdRef.current = report.id;
			}

			let imp: ReportImportDto;
			try {
				imp = await createImportMutation.mutateAsync({
					reportId,
					input: { mapping: payload.mapping },
				});
			} catch (err) {
				if (err instanceof ApiError && err.status === 409 && previousImportId) {
					const settled = await waitForOldImportSettled(
						workspaceId,
						reportId,
						previousImportId,
						5_000,
					);
					if (!settled) throw err;
					imp = await createImportMutation.mutateAsync({
						reportId,
						input: { mapping: payload.mapping },
					});
				} else {
					throw err;
				}
			}

			startUploadSession({
				workspaceId,
				reportId,
				importId: imp.id,
				file: payload.file,
			});

			setDialogOpen(false);
			router.replace(`/reports/${reportId}/import/${imp.id}`);
		} catch (err) {
			setSubmitError(toReportApiError(err).userMessage);
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<>
			<div className="flex flex-col gap-6">
				<div className="flex flex-col gap-1">
					<h2 className="type-h2 text-foreground">Create new report</h2>
					<p className="text-sm text-muted-foreground">
						Set up your report name, channel, and date range
					</p>
				</div>

				<div className="flex flex-col gap-5">
					<div className="flex flex-col gap-2">
						<Label htmlFor={nameId}>Report name</Label>
						<Input
							id={nameId}
							placeholder="e.g. Q1 2026 Amazon Sales"
							maxLength={150}
							disabled={isLocked || isSubmitting}
							aria-invalid={Boolean(errors.name)}
							{...register("name")}
						/>
						{errors.name ? (
							<p role="alert" className="text-xs text-destructive">
								{errors.name.message}
							</p>
						) : null}
					</div>

					<div className="flex flex-col gap-2">
						<Label>Sales channel</Label>
						<div
							className={cn(
								(isLocked || isSubmitting) && "pointer-events-none opacity-60",
							)}
						>
							<NavTabs
								items={channelTabs}
								value={selectedChannel}
								onValueChange={(channel) => {
									if (isLocked || isSubmitting) return;
									setValue("salesChannel", channel, {
										shouldValidate: true,
									});
								}}
								ariaLabel="Sales channel"
								layoutId="report-create-channel-tabs"
							/>
						</div>
						{errors.salesChannel ? (
							<p role="alert" className="text-xs text-destructive">
								{errors.salesChannel.message}
							</p>
						) : null}
					</div>

					<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
						<div className="flex flex-col gap-2">
							<Label htmlFor={fromId}>From Date</Label>
							<DatePicker
								id={fromId}
								value={dateFrom}
								disabled={isLocked || isSubmitting}
								aria-invalid={Boolean(errors.dateFrom)}
								placeholder="Select start date"
								onChange={(val) =>
									setValue("dateFrom", val, {
										shouldValidate: true,
									})
								}
							/>
							{errors.dateFrom ? (
								<p role="alert" className="text-xs text-destructive">
									{errors.dateFrom.message}
								</p>
							) : null}
						</div>
						<div className="flex flex-col gap-2">
							<Label htmlFor={toId}>To Date</Label>
							<DatePicker
								id={toId}
								value={dateTo}
								disabled={isLocked || isSubmitting}
								aria-invalid={Boolean(errors.dateTo)}
								placeholder="Select end date"
								onChange={(val) =>
									setValue("dateTo", val, {
										shouldValidate: true,
									})
								}
							/>
							{errors.dateTo ? (
								<p role="alert" className="text-xs text-destructive">
									{errors.dateTo.message}
								</p>
							) : null}
						</div>
					</div>

					<div className="flex flex-col gap-3 border-t border-border pt-5">
						<div className="flex flex-col gap-1">
							<h3 className="text-sm font-semibold text-foreground">
								Import orders
							</h3>
							<p className="text-xs text-muted-foreground">
								Upload a CSV order report to populate this report.
							</p>
						</div>

						{selectedPayload ? (
							<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 px-4 py-3">
								<div className="flex items-center gap-3">
									<IconFileSpreadsheet
										className="size-5 shrink-0 text-primary"
										aria-hidden="true"
									/>
									<div className="flex flex-col">
										<span className="text-sm font-medium text-foreground">
											{selectedPayload.file.name}
										</span>
										<span className="text-xs text-muted-foreground">
											{formatFileSize(selectedPayload.file.size)} •{" "}
											{selectedPayload.mappedCount} columns mapped
										</span>
									</div>
								</div>
								<div className="flex items-center gap-2">
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={isSubmitting}
										onClick={() => void handleOpenUploadDialog()}
									>
										Change file
									</Button>
									<Button
										type="button"
										size="sm"
										disabled={isSubmitting || !workspaceId}
										onClick={() => void handleUploadNow(selectedPayload)}
									>
										{isSubmitting ? "Starting upload..." : "Upload Now"}
									</Button>
								</div>
							</div>
						) : (
							<div>
								<Button
									type="button"
									variant="outline"
									disabled={!workspaceId || isSubmitting}
									onClick={() => void handleOpenUploadDialog()}
								>
									<IconUpload className="size-4" aria-hidden="true" />
									Upload CSV
								</Button>
							</div>
						)}

						{submitError ? (
							<Alert variant="destructive">
								<AlertTitle>Unable to start import</AlertTitle>
								<AlertDescription>{submitError}</AlertDescription>
							</Alert>
						) : null}
					</div>
				</div>
			</div>

			<ReportUploadDialog
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				onUploadNow={handleUploadNow}
				onSaveSelection={(payload) => setSelectedPayload(payload)}
				isSubmitting={isSubmitting}
				submitError={submitError}
			/>
		</>
	);
}

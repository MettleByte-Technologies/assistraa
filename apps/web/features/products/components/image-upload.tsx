"use client";

import { RefreshIcon, TrashIcon } from "@assistra/icons";
import { IconLoader2, IconUpload } from "@tabler/icons-react";
import {
	ALLOWED_MEDIA_MIME_TYPES,
	MAX_MEDIA_FILE_SIZE_BYTES,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { useRef, useState } from "react";
import { uploadMediaAsset } from "../api";
import { toProductApiError } from "../errors";

export interface ImageUploadValue {
	id: string;
	thumbnailUrl: string;
}

interface ImageUploadProps {
	id?: string;
	workspaceId: string | null;
	value: ImageUploadValue | null;
	onChange: (value: ImageUploadValue | null) => void;
	disabled?: boolean;
	compact?: boolean;
}

const ALLOWED_SET = new Set<string>(ALLOWED_MEDIA_MIME_TYPES);

export function ImageUpload({
	id,
	workspaceId,
	value,
	onChange,
	disabled = false,
	compact = false,
}: ImageUploadProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [isDragging, setIsDragging] = useState(false);
	const [isUploading, setIsUploading] = useState(false);
	const [progress, setProgress] = useState(0);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [lastFile, setLastFile] = useState<File | null>(null);

	const startUpload = async (file: File) => {
		if (!workspaceId || disabled) return;

		if (!ALLOWED_SET.has(file.type)) {
			setErrorMessage("Only JPEG, PNG, and WebP images are allowed.");
			return;
		}
		if (file.size > MAX_MEDIA_FILE_SIZE_BYTES) {
			setErrorMessage("Image must be 5 MB or smaller.");
			return;
		}

		setLastFile(file);
		setErrorMessage(null);
		setIsUploading(true);
		setProgress(0);

		try {
			const asset = await uploadMediaAsset(workspaceId, file, setProgress);
			onChange({ id: asset.id, thumbnailUrl: asset.thumbnailUrl });
			setLastFile(null);
		} catch (err) {
			setErrorMessage(toProductApiError(err).userMessage);
		} finally {
			setIsUploading(false);
		}
	};

	const handleFileList = (files: FileList | null) => {
		const file = files?.[0];
		if (!file) return;
		void startUpload(file);
	};

	if (value) {
		if (compact) {
			return (
				<div className="relative aspect-square w-full overflow-hidden rounded-xl border border-border bg-card">
					{/* eslint-disable-next-line @next/next/no-img-element */}
					<img
						src={value.thumbnailUrl}
						alt="Uploaded preview"
						className="size-full object-cover"
					/>
					<Button
						type="button"
						variant="secondary"
						size="icon-xs"
						aria-label="Remove image"
						disabled={disabled}
						onClick={() => onChange(null)}
						className="absolute top-1.5 right-1.5 bg-background/90 text-foreground hover:bg-background"
					>
						<TrashIcon className="size-3.5" />
					</Button>
				</div>
			);
		}

		return (
			<div className="flex items-center gap-3 rounded-xl border border-border bg-card p-2.5">
				{/* eslint-disable-next-line @next/next/no-img-element */}
				<img
					src={value.thumbnailUrl}
					alt="Uploaded preview"
					className="size-16 rounded-lg border border-border object-cover"
				/>
				<div className="min-w-0 flex-1">
					<p className="text-xs font-medium text-foreground">Image attached</p>
					<p className="text-[11px] text-muted-foreground">
						JPEG, PNG, or WebP
					</p>
				</div>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label="Remove image"
					disabled={disabled}
					onClick={() => onChange(null)}
				>
					<TrashIcon className="size-4" />
				</Button>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-1.5">
			<input
				ref={inputRef}
				id={id}
				type="file"
				accept={ALLOWED_MEDIA_MIME_TYPES.join(",")}
				disabled={disabled || isUploading || !workspaceId}
				className="sr-only"
				onChange={(e) => {
					handleFileList(e.target.files);
					e.target.value = "";
				}}
			/>

			<button
				type="button"
				disabled={disabled || isUploading || !workspaceId}
				onClick={() => inputRef.current?.click()}
				onDragOver={(e) => {
					e.preventDefault();
					if (!disabled && !isUploading) setIsDragging(true);
				}}
				onDragLeave={() => setIsDragging(false)}
				onDrop={(e) => {
					e.preventDefault();
					setIsDragging(false);
					handleFileList(e.dataTransfer.files);
				}}
				className={cn(
					"flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/20 text-center transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
					compact ? "aspect-square px-2 py-3" : "px-4 py-6",
					isDragging && "border-primary bg-primary/5",
				)}
			>
				{isUploading ? (
					<>
						<IconLoader2 className="size-5 animate-spin text-primary" />
						<span className="text-xs font-medium text-foreground">
							{compact ? `${progress}%` : `Uploading… ${progress}%`}
						</span>
						<div
							className={cn(
								"h-1.5 overflow-hidden rounded-full bg-muted",
								compact ? "w-20" : "w-36",
							)}
						>
							<div
								className="h-full bg-primary transition-all"
								style={{ width: `${progress}%` }}
							/>
						</div>
					</>
				) : (
					<>
						<IconUpload className="size-5 text-muted-foreground" />
						<span className="text-xs font-medium text-foreground">
							{compact ? "Upload" : "Click to upload or drag & drop"}
						</span>
						<span className="text-[11px] text-muted-foreground">
							{compact ? "Max 5 MB" : "JPEG, PNG, or WebP (max 5 MB)"}
						</span>
					</>
				)}
			</button>

			{errorMessage ? (
				<div className="flex items-center justify-between gap-2 text-xs text-destructive">
					<span>{errorMessage}</span>
					{lastFile ? (
						<Button
							type="button"
							variant="ghost"
							size="xs"
							onClick={() => void startUpload(lastFile)}
						>
							<RefreshIcon className="size-3.5" />
							Retry
						</Button>
					) : null}
				</div>
			) : null}
		</div>
	);
}

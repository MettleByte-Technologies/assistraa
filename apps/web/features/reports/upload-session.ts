"use client";

import type { ReportImportDto } from "@workspace/shared";
import { uploadImportFile } from "./api";
import { toReportApiError } from "./errors";

export interface ActiveUploadSession {
	importId: string;
	percent: number;
	loadedBytes: number;
	totalBytes: number;
	status: "uploading" | "done" | "error" | "aborted";
	errorMessage: string | null;
	abortController: AbortController;
}

const sessions = new Map<string, ActiveUploadSession>();
const listeners = new Set<() => void>();

function notify() {
	for (const listener of listeners) {
		listener();
	}
}

export function subscribeUploadSessions(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function getUploadSession(
	importId: string,
): ActiveUploadSession | undefined {
	return sessions.get(importId);
}

export function startUploadSession(params: {
	workspaceId: string;
	reportId: string;
	importId: string;
	file: File;
	onSettled?: (result: ReportImportDto | null) => void;
}): ActiveUploadSession {
	const existing = sessions.get(params.importId);
	if (existing && existing.status === "uploading") {
		return existing;
	}

	const abortController = new AbortController();
	const session: ActiveUploadSession = {
		importId: params.importId,
		percent: 0,
		loadedBytes: 0,
		totalBytes: params.file.size,
		status: "uploading",
		errorMessage: null,
		abortController,
	};
	sessions.set(params.importId, session);
	notify();

	uploadImportFile(
		params.workspaceId,
		params.reportId,
		params.importId,
		params.file,
		{
			signal: abortController.signal,
			onProgress: (percent, loadedBytes, totalBytes) => {
				const current = sessions.get(params.importId);
				if (current?.status !== "uploading") return;
				sessions.set(params.importId, {
					...current,
					percent,
					loadedBytes,
					totalBytes,
				});
				notify();
			},
		},
	)
		.then((dto) => {
			const current = sessions.get(params.importId);
			if (current) {
				sessions.set(params.importId, {
					...current,
					percent: 100,
					loadedBytes: current.totalBytes,
					status: "done",
				});
				notify();
			}
			params.onSettled?.(dto);
		})
		.catch((err) => {
			const isAbort = err instanceof DOMException && err.name === "AbortError";
			const current = sessions.get(params.importId);
			if (current) {
				sessions.set(params.importId, {
					...current,
					status: isAbort ? "aborted" : "error",
					errorMessage: isAbort ? null : toReportApiError(err).userMessage,
				});
				notify();
			}
			params.onSettled?.(null);
		});

	return session;
}

export function abortUploadSession(importId: string): void {
	const current = sessions.get(importId);
	if (!current) return;
	if (current.status === "uploading") {
		current.abortController.abort();
		sessions.set(importId, { ...current, status: "aborted" });
		notify();
	}
}

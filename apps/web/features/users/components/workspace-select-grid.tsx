"use client";

import { Checkbox } from "@workspace/ui/components/checkbox";
import { cn } from "@workspace/ui/lib/utils";
import type { UserWorkspaceRef } from "@/features/users/api";

interface WorkspaceSelectGridProps {
	id?: string;
	workspaces: UserWorkspaceRef[];
	value: string[];
	onChange: (workspaceIds: string[]) => void;
	disabled?: boolean;
}

function getWorkspaceInitials(name: string): string {
	const words = name.trim().split(/\s+/).filter(Boolean);
	if (words.length >= 2) {
		return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
	}
	return name.trim().slice(0, 2).toUpperCase() || "WS";
}

export function WorkspaceSelectGrid({
	id,
	workspaces,
	value,
	onChange,
	disabled = false,
}: WorkspaceSelectGridProps) {
	const selectedSet = new Set(value);
	const allSelected =
		workspaces.length > 0 && workspaces.every((ws) => selectedSet.has(ws.id));
	const someSelected =
		!allSelected && workspaces.some((ws) => selectedSet.has(ws.id));

	const toggleAll = () => {
		if (disabled) return;
		if (allSelected) {
			onChange([]);
		} else {
			onChange(workspaces.map((ws) => ws.id));
		}
	};

	const toggleWorkspace = (workspaceId: string) => {
		if (disabled) return;
		if (selectedSet.has(workspaceId)) {
			onChange(value.filter((item) => item !== workspaceId));
		} else {
			onChange([...value, workspaceId]);
		}
	};

	if (workspaces.length === 0) {
		return (
			<div
				id={id}
				className="rounded-xl border border-border bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground"
			>
				No available workspaces to assign.
			</div>
		);
	}

	const selectAllId = `${id ?? "ws-grid"}-select-all`;

	return (
		<div id={id} className="flex flex-col gap-2.5">
			<div className="flex items-center justify-between gap-2 px-0.5">
				<span className="text-xs text-muted-foreground">
					{value.length} of {workspaces.length} selected
				</span>
				<label
					htmlFor={selectAllId}
					className={cn(
						"flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground select-none",
						disabled && "cursor-not-allowed opacity-50",
					)}
				>
					<Checkbox
						id={selectAllId}
						checked={allSelected}
						indeterminate={someSelected}
						disabled={disabled}
						onCheckedChange={toggleAll}
					/>
					<span>Select all</span>
				</label>
			</div>

			<div className="grid max-h-56 grid-cols-1 gap-2.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
				{workspaces.map((ws) => {
					const checked = selectedSet.has(ws.id);
					const checkboxId = `${id ?? "ws-grid"}-${ws.id}`;
					return (
						<label
							key={ws.id}
							htmlFor={checkboxId}
							className={cn(
								"flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all select-none",
								checked
									? "border-primary bg-primary/5 ring-1 ring-primary/20"
									: "border-border bg-card hover:border-primary/40 hover:bg-muted/30",
								disabled && "cursor-not-allowed opacity-50",
							)}
						>
							<div className="flex min-w-0 flex-1 items-center gap-2.5">
								<div
									className={cn(
										"flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold transition-colors",
										checked
											? "bg-primary text-primary-foreground"
											: "bg-muted text-muted-foreground",
									)}
								>
									{getWorkspaceInitials(ws.name)}
								</div>
								<span className="truncate text-sm font-medium text-foreground">
									{ws.name}
								</span>
							</div>
							<Checkbox
								id={checkboxId}
								checked={checked}
								disabled={disabled}
								onCheckedChange={() => toggleWorkspace(ws.id)}
							/>
						</label>
					);
				})}
			</div>
		</div>
	);
}

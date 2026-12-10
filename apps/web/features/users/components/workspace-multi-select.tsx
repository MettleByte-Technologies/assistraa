"use client";

import { ArrowDownIcon } from "@assistra/icons";
import { Badge } from "@workspace/ui/components/badge";
import { Checkbox } from "@workspace/ui/components/checkbox";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@workspace/ui/components/popover";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";
import type { UserWorkspaceRef } from "@/features/users/api";

interface WorkspaceMultiSelectProps {
	id?: string;
	workspaces: UserWorkspaceRef[];
	value: string[];
	onChange: (workspaceIds: string[]) => void;
	disabled?: boolean;
	invalid?: boolean;
	placeholder?: string;
}

export function WorkspaceMultiSelect({
	id,
	workspaces,
	value,
	onChange,
	disabled = false,
	invalid = false,
	placeholder = "Select workspaces",
}: WorkspaceMultiSelectProps) {
	const [open, setOpen] = useState(false);

	const selectedSet = new Set(value);
	const selectedWorkspaces = workspaces.filter((ws) => selectedSet.has(ws.id));

	const toggleWorkspace = (workspaceId: string) => {
		if (selectedSet.has(workspaceId)) {
			onChange(value.filter((item) => item !== workspaceId));
		} else {
			onChange([...value, workspaceId]);
		}
	};

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<button
						id={id}
						type="button"
						disabled={disabled}
						aria-invalid={invalid || undefined}
						className={cn(
							"flex min-h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-input/30 px-3 py-2 text-left text-sm transition-[color,background-color,border-color,box-shadow] duration-150 ease-out outline-none hover:border-primary/40 hover:bg-input/40 focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted/40 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20",
						)}
					/>
				}
			>
				<div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
					{selectedWorkspaces.length === 0 ? (
						<span className="text-muted-foreground">{placeholder}</span>
					) : (
						selectedWorkspaces.map((ws) => (
							<Badge
								key={ws.id}
								variant="neutral"
								shape="rounded"
								className="max-w-[10rem] truncate"
							>
								{ws.name}
							</Badge>
						))
					)}
				</div>
				<ArrowDownIcon className="size-4 shrink-0 text-muted-foreground" />
			</PopoverTrigger>
			<PopoverContent align="start" sideOffset={4} className="w-72 p-1.5">
				{workspaces.length === 0 ? (
					<p className="px-2.5 py-2 text-sm text-muted-foreground">
						No available workspaces.
					</p>
				) : (
					<div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
						{workspaces.map((ws) => {
							const checked = selectedSet.has(ws.id);
							const checkboxId = `${id ?? "ws-select"}-${ws.id}`;
							return (
								<label
									key={ws.id}
									htmlFor={checkboxId}
									className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-popover-foreground transition-colors hover:bg-accent/50"
								>
									<Checkbox
										id={checkboxId}
										checked={checked}
										onCheckedChange={() => toggleWorkspace(ws.id)}
									/>
									<span className="min-w-0 flex-1 truncate">{ws.name}</span>
								</label>
							);
						})}
					</div>
				)}
			</PopoverContent>
		</Popover>
	);
}

"use client";

import { ArrowDown2Icon, ExportIcon, ImportIcon } from "@assistra/icons";
import { IconLoader2 } from "@tabler/icons-react";
import type { MarginFilterQuery } from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { toast } from "@workspace/ui/components/toast";
import { toMarginApiError } from "../errors";
import { useExportMarginCsvMutation } from "../hooks";

interface MarginExportMenuProps {
	workspaceId: string | null;
	query: MarginFilterQuery;
}

export function MarginExportMenu({
	workspaceId,
	query,
}: MarginExportMenuProps) {
	const exportMutation = useExportMarginCsvMutation(workspaceId ?? "");
	const isExporting = exportMutation.isPending;

	const handleExport = async () => {
		if (!workspaceId || isExporting) return;
		try {
			await exportMutation.mutateAsync(query);
			toast.add({ title: "Margin CSV exported", type: "success" });
		} catch (error) {
			toast.add({ title: toMarginApiError(error).userMessage, type: "error" });
		}
	};

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						type="button"
						variant="outline"
						disabled={!workspaceId || isExporting}
						aria-busy={isExporting}
					/>
				}
			>
				{isExporting ? (
					<IconLoader2 className="size-4 animate-spin" />
				) : (
					<ExportIcon className="size-4" />
				)}
				{isExporting ? "Exporting…" : "Import / Export"}
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuItem disabled>
					<ImportIcon className="size-4" />
					Import CSV
				</DropdownMenuItem>
				<DropdownMenuItem
					disabled={isExporting}
					onClick={() => void handleExport()}
				>
					<ExportIcon className="size-4" />
					Export CSV
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

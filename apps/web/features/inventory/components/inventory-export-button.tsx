"use client";

import { ExportIcon } from "@assistra/icons";
import { IconLoader2 } from "@tabler/icons-react";
import type { InventoryFilterQuery } from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import { toast } from "@workspace/ui/components/toast";
import { toInventoryApiError } from "../errors";
import { useExportInventoryCsvMutation } from "../hooks";

interface InventoryExportButtonProps {
	workspaceId: string | null;
	query: InventoryFilterQuery;
}

export function InventoryExportButton({
	workspaceId,
	query,
}: InventoryExportButtonProps) {
	const exportMutation = useExportInventoryCsvMutation(workspaceId ?? "");
	const isExporting = exportMutation.isPending;

	const handleExport = async () => {
		if (!workspaceId || isExporting) return;
		try {
			await exportMutation.mutateAsync(query);
			toast.add({ title: "Inventory CSV exported", type: "success" });
		} catch (error) {
			toast.add({
				title: toInventoryApiError(error).userMessage,
				type: "error",
			});
		}
	};

	return (
		<Button
			type="button"
			variant="outline"
			disabled={!workspaceId || isExporting}
			aria-busy={isExporting}
			onClick={() => void handleExport()}
		>
			{isExporting ? (
				<IconLoader2 className="size-4 animate-spin" />
			) : (
				<ExportIcon className="size-4" />
			)}
			{isExporting ? "Exporting…" : "Export CSV"}
		</Button>
	);
}

"use client";

import { IconLoader2 } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import type { WarehouseDto } from "@workspace/shared";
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
import { toast } from "@workspace/ui/components/toast";
import { toWarehouseApiError } from "../errors";
import { useDeleteWarehouseMutation, warehouseKeys } from "../hooks";

interface WarehouseDeleteDialogProps {
	workspaceId: string;
	warehouse: WarehouseDto | null;
	onOpenChange: (open: boolean) => void;
	onDeleted: () => void;
}

export function WarehouseDeleteDialog({
	workspaceId,
	warehouse,
	onOpenChange,
	onDeleted,
}: WarehouseDeleteDialogProps) {
	const queryClient = useQueryClient();
	const deleteMutation = useDeleteWarehouseMutation(workspaceId);

	const handleConfirm = async () => {
		if (!warehouse) return;
		try {
			await deleteMutation.mutateAsync(warehouse.id);
			toast.add({
				title: "Warehouse deleted",
				type: "success",
			});
			onOpenChange(false);
			onDeleted();
		} catch (error) {
			const mapped = toWarehouseApiError(error);
			if (mapped.kind === "not_found") {
				void queryClient.invalidateQueries({
					queryKey: warehouseKeys.all(workspaceId),
				});
				toast.add({
					title: "This warehouse was already deleted.",
					type: "info",
				});
				onOpenChange(false);
				onDeleted();
				return;
			}
			toast.add({
				title: mapped.userMessage,
				type: "error",
			});
		}
	};

	return (
		<AlertDialog
			open={Boolean(warehouse)}
			onOpenChange={(nextOpen) => {
				if (deleteMutation.isPending) return;
				onOpenChange(nextOpen);
			}}
		>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>
						Delete &ldquo;{warehouse?.name}&rdquo;?
					</AlertDialogTitle>
					<AlertDialogDescription>
						This warehouse will be removed from your active catalog list.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={deleteMutation.isPending}>
						Cancel
					</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						disabled={deleteMutation.isPending}
						onClick={handleConfirm}
					>
						{deleteMutation.isPending ? (
							<>
								<IconLoader2 className="size-4 animate-spin" />
								Deleting…
							</>
						) : (
							"Delete"
						)}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

"use client";

import { IconLoader2 } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import type { ProductListItemDto } from "@workspace/shared";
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
import { toProductApiError } from "../errors";
import { productKeys, useDeleteProductMutation } from "../hooks";

interface ProductDeleteDialogProps {
	workspaceId: string;
	product: ProductListItemDto | null;
	onOpenChange: (open: boolean) => void;
	onDeleted: () => void;
}

export function ProductDeleteDialog({
	workspaceId,
	product,
	onOpenChange,
	onDeleted,
}: ProductDeleteDialogProps) {
	const queryClient = useQueryClient();
	const deleteMutation = useDeleteProductMutation(workspaceId);

	const handleConfirm = async () => {
		if (!product) return;
		try {
			await deleteMutation.mutateAsync(product.id);
			toast.add({
				title: "Product deleted",
				type: "success",
			});
			onOpenChange(false);
			onDeleted();
		} catch (error) {
			const mapped = toProductApiError(error);
			if (mapped.kind === "not_found") {
				void queryClient.invalidateQueries({
					queryKey: productKeys.all(workspaceId),
				});
				toast.add({
					title: "This product was already deleted.",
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
			open={Boolean(product)}
			onOpenChange={(nextOpen) => {
				if (deleteMutation.isPending) return;
				onOpenChange(nextOpen);
			}}
		>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>
						Delete &ldquo;{product?.name}&rdquo;?
					</AlertDialogTitle>
					<AlertDialogDescription>
						This product and its variants will be removed from your active
						catalog list.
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

"use client";

import { IconLoader2 } from "@tabler/icons-react";
import {
	bulkUpdateInventorySchema,
	FULFILLMENT_TYPES,
	type FulfillmentType,
	type InventoryWarehouseDto,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@workspace/ui/components/select";
import { toast } from "@workspace/ui/components/toast";
import { useEffect, useState } from "react";
import { toInventoryApiError } from "../errors";
import { useBulkUpdateInventoryMutation } from "../hooks";
import { FULFILLMENT_LABELS } from "../labels";
import { parseStockInput } from "../stock-input";

const KEEP_FULFILLMENT = "KEEP";

interface InventoryBulkEditDialogProps {
	workspaceId: string;
	variantIds: string[];
	warehouses: InventoryWarehouseDto[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onUpdated: () => void;
}

export function InventoryBulkEditDialog({
	workspaceId,
	variantIds,
	warehouses,
	open,
	onOpenChange,
	onUpdated,
}: InventoryBulkEditDialogProps) {
	const mutation = useBulkUpdateInventoryMutation(workspaceId);
	const [fulfillment, setFulfillment] = useState<FulfillmentType | "">("");
	const [stockInputs, setStockInputs] = useState<Record<string, string>>({});
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (open) {
			setFulfillment("");
			setStockInputs({});
			setError(null);
		}
	}, [open]);

	const handleSubmit = async () => {
		let stocks: { warehouseId: string; quantity: number }[];
		try {
			stocks = Object.entries(stockInputs)
				.filter(([, value]) => value.trim().length > 0)
				.map(([warehouseId, value]) => ({
					warehouseId,
					quantity: parseStockInput(value),
				}));
		} catch (err) {
			setError(
				err instanceof RangeError ? err.message : "Enter a whole number.",
			);
			return;
		}

		const parsed = bulkUpdateInventorySchema.safeParse({
			ids: variantIds,
			...(fulfillment ? { fulfillment } : {}),
			...(stocks.length > 0 ? { stocks } : {}),
		});
		if (!parsed.success) {
			setError("Set a fulfillment or at least one stock quantity.");
			return;
		}

		try {
			const result = await mutation.mutateAsync(parsed.data);
			toast.add({
				title: "Inventory updated",
				description: `${result.updatedVariants} variant(s) updated.`,
				type: "success",
			});
			onOpenChange(false);
			onUpdated();
		} catch (err) {
			toast.add({ title: toInventoryApiError(err).userMessage, type: "error" });
		}
	};

	const count = variantIds.length;

	return (
		<Dialog
			open={open}
			onOpenChange={(nextOpen) => {
				if (mutation.isPending) return;
				onOpenChange(nextOpen);
			}}
		>
			<DialogContent className="max-h-[80vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>
						Edit {count} variant{count === 1 ? "" : "s"}
					</DialogTitle>
					<DialogDescription>
						Set a fulfillment, stock per warehouse, or both. Empty fields are
						left unchanged.
					</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col gap-4">
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="inventory-bulk-fulfillment">Fulfillment</Label>
						<Select
							value={fulfillment || KEEP_FULFILLMENT}
							onValueChange={(val) => {
								setFulfillment(
									FULFILLMENT_TYPES.find((type) => type === val) ?? "",
								);
								setError(null);
							}}
						>
							<SelectTrigger id="inventory-bulk-fulfillment" className="w-full">
								<SelectValue placeholder="Keep current" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={KEEP_FULFILLMENT}>Keep current</SelectItem>
								{FULFILLMENT_TYPES.map((type) => (
									<SelectItem key={type} value={type}>
										{FULFILLMENT_LABELS[type]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					{warehouses.length === 0 ? (
						<p className="text-sm text-muted-foreground">
							No warehouses in this workspace yet.
						</p>
					) : (
						<div className="grid grid-cols-2 gap-3">
							{warehouses.map((warehouse) => (
								<div key={warehouse.id} className="flex flex-col gap-1.5">
									<Label htmlFor={`inventory-bulk-stock-${warehouse.id}`}>
										{warehouse.name}
									</Label>
									<Input
										id={`inventory-bulk-stock-${warehouse.id}`}
										inputMode="numeric"
										value={stockInputs[warehouse.id] ?? ""}
										onChange={(e) => {
											setStockInputs((prev) => ({
												...prev,
												[warehouse.id]: e.target.value,
											}));
											setError(null);
										}}
										placeholder="Leave empty to keep"
									/>
								</div>
							))}
						</div>
					)}

					{error ? <p className="text-xs text-destructive">{error}</p> : null}
				</div>

				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={mutation.isPending}
						onClick={() => onOpenChange(false)}
					>
						Cancel
					</Button>
					<Button
						type="button"
						disabled={mutation.isPending}
						onClick={() => void handleSubmit()}
					>
						{mutation.isPending ? (
							<>
								<IconLoader2 className="size-4 animate-spin" />
								Saving…
							</>
						) : (
							"Save"
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

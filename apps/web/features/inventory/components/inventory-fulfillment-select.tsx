"use client";

import { FULFILLMENT_TYPES, type FulfillmentType } from "@workspace/shared";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@workspace/ui/components/select";
import { toast } from "@workspace/ui/components/toast";
import { useState } from "react";
import { FULFILLMENT_LABELS } from "../labels";

interface InventoryFulfillmentSelectProps {
	variantId: string;
	value: FulfillmentType;
	onSave: (variantId: string, fulfillment: FulfillmentType) => Promise<unknown>;
}

export function InventoryFulfillmentSelect({
	variantId,
	value,
	onSave,
}: InventoryFulfillmentSelectProps) {
	const [isSaving, setIsSaving] = useState(false);

	const handleValueChange = async (next: unknown) => {
		const fulfillment = FULFILLMENT_TYPES.find((type) => type === next);
		if (!fulfillment || fulfillment === value || isSaving) return;
		setIsSaving(true);
		try {
			await onSave(variantId, fulfillment);
		} catch {
			toast.add({ title: "Could not update fulfillment.", type: "error" });
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<Select
			value={value}
			onValueChange={(next) => void handleValueChange(next)}
			disabled={isSaving}
		>
			<SelectTrigger
				size="sm"
				className="min-w-[110px]"
				aria-label="Fulfillment"
			>
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{FULFILLMENT_TYPES.map((type) => (
					<SelectItem key={type} value={type}>
						{FULFILLMENT_LABELS[type]}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

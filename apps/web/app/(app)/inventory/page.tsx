import { Suspense } from "react";
import { InventoryScreen } from "@/features/inventory/components/inventory-screen";

export default function InventoryPage() {
	return (
		<Suspense>
			<InventoryScreen />
		</Suspense>
	);
}

import { Suspense } from "react";
import { WarehousesScreen } from "@/features/warehouses/components/warehouses-screen";

export default function WarehousePage() {
	return (
		<Suspense>
			<WarehousesScreen />
		</Suspense>
	);
}

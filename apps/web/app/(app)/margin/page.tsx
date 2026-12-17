import { Suspense } from "react";
import { MarginScreen } from "@/features/margin/components/margin-screen";

export default function MarginPage() {
	return (
		<Suspense>
			<MarginScreen />
		</Suspense>
	);
}

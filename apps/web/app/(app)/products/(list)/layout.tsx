import type { ReactNode } from "react";
import { Suspense } from "react";
import { ProductsScreen } from "@/features/products/components/products-screen";

export default function ProductsListLayout({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<>
			<Suspense>
				<ProductsScreen />
			</Suspense>
			{children}
		</>
	);
}

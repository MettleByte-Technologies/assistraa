import { Suspense } from "react";
import { ProductViewDrawer } from "@/features/products/components/product-view-drawer";
import { ProductsScreen } from "@/features/products/components/products-screen";

export default async function ProductViewPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	return (
		<Suspense>
			<ProductsScreen />
			<ProductViewDrawer productId={id} />
		</Suspense>
	);
}

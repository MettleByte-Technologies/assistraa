import { ProductWizard } from "@/features/products/components/wizard/product-wizard";

export default async function EditProductPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	return <ProductWizard mode="edit" productId={id} />;
}

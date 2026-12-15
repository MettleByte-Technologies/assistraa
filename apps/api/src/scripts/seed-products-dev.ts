import "dotenv/config";
import { createProductSchema } from "@workspace/shared";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { createImageStorageRegistry } from "../lib/storage/storage-registry";
import { createBrand } from "../modules/brands/brands.service";
import { createProductCategory } from "../modules/product-categories/product-categories.service";
import { createProduct } from "../modules/products/products.service";
import { createVariantType } from "../modules/variant-types/variant-types.service";

if (process.env.NODE_ENV !== "development") {
	throw new Error(
		`seed-products-dev refuses to run when NODE_ENV=${process.env.NODE_ENV ?? "(unset)"} (must be "development")`,
	);
}

const rawWorkspaceId = process.argv[2]?.trim();
if (!rawWorkspaceId) {
	throw new Error(
		"Usage: NODE_ENV=development tsx --env-file=.env src/scripts/seed-products-dev.ts <workspaceId>",
	);
}
const workspaceId: string = rawWorkspaceId;

async function ensureLookup(
	existing: Array<{ id: string; name: string }>,
	name: string,
	createFn: () => Promise<{ id: string; name: string }>,
) {
	const match = existing.find(
		(item) => item.name.toLowerCase() === name.toLowerCase(),
	);
	if (match) return match;
	return createFn();
}

async function main() {
	const workspace = await prisma.workspace.findFirst({
		where: { id: workspaceId, deletedAt: null },
		select: { id: true, createdById: true },
	});
	if (!workspace) {
		throw new Error(`Active workspace ${workspaceId} not found`);
	}

	const userId = workspace.createdById;

	const existingBrands = await prisma.brand.findMany({
		where: { workspaceId },
		select: { id: true, name: true },
	});
	const existingCategories = await prisma.productCategory.findMany({
		where: { workspaceId },
		select: { id: true, name: true },
	});
	const existingVariantTypes = await prisma.variantType.findMany({
		where: { workspaceId },
		select: { id: true, name: true },
	});

	const acme = await ensureLookup(existingBrands, "Acme", () =>
		createBrand(prisma, { userId, workspaceId, input: { name: "Acme" } }),
	);
	const northstar = await ensureLookup(existingBrands, "Northstar", () =>
		createBrand(prisma, {
			userId,
			workspaceId,
			input: { name: "Northstar" },
		}),
	);
	const electronics = await ensureLookup(
		existingCategories,
		"Electronics",
		() =>
			createProductCategory(prisma, {
				userId,
				workspaceId,
				input: { name: "Electronics" },
			}),
	);
	const sizeType = await ensureLookup(existingVariantTypes, "Size", () =>
		createVariantType(prisma, {
			userId,
			workspaceId,
			input: { name: "Size" },
		}),
	);
	const colorType = await ensureLookup(existingVariantTypes, "Color", () =>
		createVariantType(prisma, {
			userId,
			workspaceId,
			input: { name: "Color" },
		}),
	);

	const samples = [
		{
			name: "Ergonomic Wireless Mouse",
			brandId: acme.id,
			productCategoryId: electronics.id,
			upc: "012345678901",
			asin: "B08N5WRWNW",
			salesChannel: "AMAZON" as const,
			fulfillment: "FBA" as const,
			links: ["https://example.com/mouse", "https://amazon.com/dp/B08N5WRWNW"],
			description: "Silent clicks.\n2.4GHz USB-C receiver included.",
			variants: [
				{
					variantTypeId: colorType.id,
					name: "Matte Black",
					sku: "DEV-MOUSE-BLK",
					sellingPrice: 2999,
					shippingCharged: 0,
					cogs: 900,
					prepAndLabel: 100,
					shippingCost: 350,
				},
				{
					variantTypeId: colorType.id,
					name: "Arctic White",
					sku: "DEV-MOUSE-WHT",
					sellingPrice: 3199,
					shippingCharged: 0,
					cogs: 950,
					prepAndLabel: 100,
					shippingCost: 350,
				},
			],
		},
		{
			name: "USB-C Braided Cable 2m",
			brandId: northstar.id,
			productCategoryId: electronics.id,
			upc: "0987654321098",
			salesChannel: "SHOPIFY" as const,
			fulfillment: "DROPSHIP" as const,
			links: ["https://shop.example.com/cable"],
			description: "100W PD fast-charging nylon braided cable.",
			variants: [
				{
					variantTypeId: sizeType.id,
					name: "2 Meter",
					sku: "DEV-CABLE-2M",
					sellingPrice: 1499,
					shippingCharged: 299,
					cogs: 400,
					shippingCost: 350,
				},
			],
		},
		{
			name: "Aluminum Laptop Stand (Low Margin)",
			brandId: acme.id,
			productCategoryId: electronics.id,
			upc: "12345678901234",
			asin: "B09STAND001",
			salesChannel: "WALMART" as const,
			fulfillment: "WFS" as const,
			links: [],
			description: "Foldable anodized aluminum stand.",
			variants: [
				{
					variantTypeId: sizeType.id,
					name: "Standard",
					sku: "DEV-STAND-STD",
					sellingPrice: 1999,
					shippingCharged: 0,
					cogs: 1500,
					prepAndLabel: 150,
					channelInbound: 100,
					shippingCost: 450,
				},
			],
		},
		{
			name: "Mechanical Keyboard 75%",
			brandId: northstar.id,
			productCategoryId: electronics.id,
			upc: "234567890123",
			salesChannel: "AMAZON" as const,
			fulfillment: "FBM" as const,
			links: ["https://amazon.com/dp/B09KEYB075"],
			description:
				"Hot-swappable 75% mechanical keyboard fulfilled by merchant.",
			variants: [
				{
					variantTypeId: colorType.id,
					name: "Charcoal",
					sku: "DEV-KEYB-CHR",
					sellingPrice: 7999,
					shippingCharged: 499,
					cogs: 3200,
					prepAndLabel: 150,
					shippingCost: 650,
				},
			],
		},
	];

	const storageRegistry = createImageStorageRegistry(env);

	for (const raw of samples) {
		const parsed = createProductSchema.parse(raw);
		const created = await createProduct(prisma, {
			userId,
			workspaceId,
			input: parsed,
			storageRegistry,
		});
		console.log(`Seeded product: ${created.name} (${created.id})`);
	}
}

main()
	.catch((err) => {
		console.error(err);
		process.exitCode = 1;
	})
	.finally(() => prisma.$disconnect());

import { type Router as ExpressRouter, Router } from "express";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import { requireAuth } from "../../middlewares/require-auth";
import { brandsRoutes } from "../brands/brands.routes";
import { inventoryRoutes } from "../inventory/inventory.routes";
import { marginRoutes } from "../margin/margin.routes";
import { createMediaRoutes } from "../media/media.routes";
import { productCategoriesRoutes } from "../product-categories/product-categories.routes";
import { createProductsRoutes } from "../products/products.routes";
import { createPurchaseOrdersRoutes } from "../purchase-orders/purchase-orders.routes";
import { reportsRoutes } from "../reports/reports.routes";
import { variantTypesRoutes } from "../variant-types/variant-types.routes";
import { warehousesRoutes } from "../warehouses/warehouses.routes";
import {
	createInvitationController,
	createWorkspaceController,
	deleteWorkspaceController,
	getWorkspaceController,
	listMembersController,
	listWorkspacesController,
	switchWorkspaceController,
	updateWorkspaceController,
} from "./workspaces.controller";

export function createWorkspacesRoutes(deps?: {
	imageStorageRegistry?: ImageStorageRegistry;
}): ExpressRouter {
	const router: ExpressRouter = Router();

	router.use(requireAuth);

	router.get("/", listWorkspacesController);
	router.post("/", createWorkspaceController);
	router.get("/:workspaceId", getWorkspaceController);
	router.patch("/:workspaceId", updateWorkspaceController);
	router.delete("/:workspaceId", deleteWorkspaceController);
	router.post("/:workspaceId/switch", switchWorkspaceController);
	router.get("/:workspaceId/members", listMembersController);
	router.post("/:workspaceId/invitations", createInvitationController);
	router.use("/:workspaceId/brands", brandsRoutes);
	router.use("/:workspaceId/product-categories", productCategoriesRoutes);
	router.use("/:workspaceId/variant-types", variantTypesRoutes);
	router.use("/:workspaceId/warehouses", warehousesRoutes);
	router.use("/:workspaceId/margin", marginRoutes);
	router.use("/:workspaceId/inventory", inventoryRoutes);
	router.use("/:workspaceId/reports", reportsRoutes);
	if (deps?.imageStorageRegistry) {
		router.use(
			"/:workspaceId/products",
			createProductsRoutes(deps.imageStorageRegistry),
		);
		router.use(
			"/:workspaceId/media",
			createMediaRoutes(deps.imageStorageRegistry),
		);
		router.use(
			"/:workspaceId/purchase-orders",
			createPurchaseOrdersRoutes({
				imageStorageRegistry: deps.imageStorageRegistry,
			}),
		);
	}

	return router;
}

export const workspacesRoutes: ExpressRouter = createWorkspacesRoutes();

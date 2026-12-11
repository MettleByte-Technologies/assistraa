import { type Router as ExpressRouter, Router } from "express";
import { requireAuth } from "../../middlewares/require-auth";
import { brandsRoutes } from "../brands/brands.routes";
import { productCategoriesRoutes } from "../product-categories/product-categories.routes";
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

export const workspacesRoutes: ExpressRouter = Router();

workspacesRoutes.use(requireAuth);

workspacesRoutes.get("/", listWorkspacesController);
workspacesRoutes.post("/", createWorkspaceController);
workspacesRoutes.get("/:workspaceId", getWorkspaceController);
workspacesRoutes.patch("/:workspaceId", updateWorkspaceController);
workspacesRoutes.delete("/:workspaceId", deleteWorkspaceController);
workspacesRoutes.post("/:workspaceId/switch", switchWorkspaceController);
workspacesRoutes.get("/:workspaceId/members", listMembersController);
workspacesRoutes.post("/:workspaceId/invitations", createInvitationController);
workspacesRoutes.use("/:workspaceId/brands", brandsRoutes);
workspacesRoutes.use(
	"/:workspaceId/product-categories",
	productCategoriesRoutes,
);
workspacesRoutes.use("/:workspaceId/variant-types", variantTypesRoutes);
workspacesRoutes.use("/:workspaceId/warehouses", warehousesRoutes);

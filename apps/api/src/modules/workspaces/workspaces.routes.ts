import { type Router as ExpressRouter, Router } from "express";
import {
	requireAuth,
	requireWorkspaceRole,
} from "../../middlewares/require-auth";
import {
	acceptInvitationController,
	createInvitationController,
	createWorkspaceController,
	listMembersController,
	listWorkspacesController,
} from "./workspaces.controller";

export const workspacesRoutes: ExpressRouter = Router();

workspacesRoutes.use(requireAuth);

workspacesRoutes.get("/", listWorkspacesController);
workspacesRoutes.post("/", createWorkspaceController);
workspacesRoutes.get(
	"/:workspaceId/members",
	requireWorkspaceRole("SUPER_ADMIN", "ADMIN", "USER"),
	listMembersController,
);
workspacesRoutes.post(
	"/:workspaceId/invitations",
	requireWorkspaceRole("SUPER_ADMIN", "ADMIN"),
	createInvitationController,
);
workspacesRoutes.post("/invitations/accept", acceptInvitationController);

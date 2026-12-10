import { type Router as ExpressRouter, Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middlewares/require-auth";
import {
	createInvitationsController,
	lookupInvitationController,
	resendInvitationByIdController,
	revokeInvitationByIdController,
} from "./invitations.controller";

const lookupIpLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	limit: 30,
	standardHeaders: true,
	legacyHeaders: false,
});

export const invitationsRoutes: ExpressRouter = Router();

invitationsRoutes.post("/lookup", lookupIpLimiter, lookupInvitationController);

invitationsRoutes.use(requireAuth);

invitationsRoutes.post("/", createInvitationsController);
invitationsRoutes.post("/:invitationId/resend", resendInvitationByIdController);
invitationsRoutes.delete("/:invitationId", revokeInvitationByIdController);

import { type Router as ExpressRouter, Router } from "express";
import { requireAuth } from "../../middlewares/require-auth";
import {
	deleteUserController,
	getMeController,
	listUsersController,
	onboardingController,
	updateUserController,
} from "./users.controller";

export const usersRoutes: ExpressRouter = Router();

usersRoutes.use(requireAuth);

usersRoutes.get("/me", getMeController);
usersRoutes.post("/onboarding", onboardingController);
usersRoutes.get("/", listUsersController);
usersRoutes.patch("/:userId", updateUserController);
usersRoutes.delete("/:userId", deleteUserController);

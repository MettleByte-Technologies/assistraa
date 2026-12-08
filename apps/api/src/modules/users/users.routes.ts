import { type Router as ExpressRouter, Router } from "express";
import { requireAuth } from "../../middlewares/require-auth";
import { getMeController, onboardingController } from "./users.controller";

export const usersRoutes: ExpressRouter = Router();

usersRoutes.use(requireAuth);

usersRoutes.get("/me", getMeController);
usersRoutes.post("/onboarding", onboardingController);

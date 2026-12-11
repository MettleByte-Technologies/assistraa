import { type Router as ExpressRouter, Router } from "express";
import { createLookupPostRateLimiter } from "../catalog/catalog-lookup";
import {
	createVariantTypeController,
	listVariantTypesController,
} from "./variant-types.controller";

export const variantTypesRoutes: ExpressRouter = Router({ mergeParams: true });

variantTypesRoutes.get("/", listVariantTypesController);
variantTypesRoutes.post(
	"/",
	createLookupPostRateLimiter(),
	createVariantTypeController,
);

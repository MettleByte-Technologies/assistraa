import { type Router as ExpressRouter, Router } from "express";
import { createLookupPostRateLimiter } from "../catalog/catalog-lookup";
import {
	createBrandController,
	listBrandsController,
} from "./brands.controller";

export const brandsRoutes: ExpressRouter = Router({ mergeParams: true });

brandsRoutes.get("/", listBrandsController);
brandsRoutes.post("/", createLookupPostRateLimiter(), createBrandController);

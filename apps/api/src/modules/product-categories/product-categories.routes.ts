import { type Router as ExpressRouter, Router } from "express";
import { createLookupPostRateLimiter } from "../catalog/catalog-lookup";
import {
	createProductCategoryController,
	listProductCategoriesController,
} from "./product-categories.controller";

export const productCategoriesRoutes: ExpressRouter = Router({
	mergeParams: true,
});

productCategoriesRoutes.get("/", listProductCategoriesController);
productCategoriesRoutes.post(
	"/",
	createLookupPostRateLimiter(),
	createProductCategoryController,
);

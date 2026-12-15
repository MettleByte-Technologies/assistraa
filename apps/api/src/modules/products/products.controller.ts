import {
	bulkDeleteProductsSchema,
	createProductSchema,
	productIdParamSchema,
	productListQuerySchema,
	skuListQuerySchema,
	updateProductSchema,
	workspaceIdParamSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import type { AuthLocals } from "../../types/auth-locals";
import { createProductContentSanitizer } from "./product-content.sanitizer";
import {
	bulkDeleteProducts,
	copyProduct,
	createProduct,
	deleteProduct,
	getProduct,
	listProductSkus,
	listProducts,
	updateProduct,
} from "./products.service";

export function createProductsControllers(
	storageRegistry: ImageStorageRegistry,
) {
	const contentSanitizer = createProductContentSanitizer();
	return {
		async list(
			req: Request,
			res: Response<unknown, AuthLocals>,
		): Promise<void> {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const query = productListQuerySchema.parse(req.query);
			const result = await listProducts(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				query,
				storageRegistry,
			});
			sendSuccess(res, result);
		},

		async listSkus(
			req: Request,
			res: Response<unknown, AuthLocals>,
		): Promise<void> {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const query = skuListQuerySchema.parse(req.query);
			const skus = await listProductSkus(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				query,
			});
			sendSuccess(res, { skus });
		},

		async get(req: Request, res: Response<unknown, AuthLocals>): Promise<void> {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = productIdParamSchema.parse(req.params);
			const product = await getProduct(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
				storageRegistry,
			});
			sendSuccess(res, { product });
		},

		async create(
			req: Request,
			res: Response<unknown, AuthLocals>,
		): Promise<void> {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const input = createProductSchema.parse(req.body);
			const product = await createProduct(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				input,
				storageRegistry,
				contentSanitizer,
			});
			sendSuccess(res, { product }, 201);
		},

		async update(
			req: Request,
			res: Response<unknown, AuthLocals>,
		): Promise<void> {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = productIdParamSchema.parse(req.params);
			const input = updateProductSchema.parse(req.body);
			const product = await updateProduct(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
				input,
				storageRegistry,
				contentSanitizer,
			});
			sendSuccess(res, { product });
		},

		async remove(
			req: Request,
			res: Response<unknown, AuthLocals>,
		): Promise<void> {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = productIdParamSchema.parse(req.params);
			const result = await deleteProduct(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
			});
			sendSuccess(res, result);
		},

		async bulkRemove(
			req: Request,
			res: Response<unknown, AuthLocals>,
		): Promise<void> {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const input = bulkDeleteProductsSchema.parse(req.body);
			const result = await bulkDeleteProducts(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				input,
			});
			sendSuccess(res, result);
		},

		async copy(
			req: Request,
			res: Response<unknown, AuthLocals>,
		): Promise<void> {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = productIdParamSchema.parse(req.params);
			const product = await copyProduct(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
				storageRegistry,
			});
			sendSuccess(res, { product }, 201);
		},
	};
}

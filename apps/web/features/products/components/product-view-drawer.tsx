"use client";

import { EditIcon, RefreshIcon } from "@assistra/icons";
import { IconX } from "@tabler/icons-react";
import { Button } from "@workspace/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@workspace/ui/components/empty";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@workspace/ui/components/sheet";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { toast } from "@workspace/ui/components/toast";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { useCurrentUser } from "@/features/auth/hooks";
import { toProductApiError } from "../errors";
import { useProductQuery } from "../hooks";
import { ProductDetails } from "./product-details";

interface ProductViewDrawerProps {
	productId: string;
}

export function ProductViewDrawer({ productId }: ProductViewDrawerProps) {
	const router = useRouter();
	const searchParams = useSearchParams();
	const handledNotFoundRef = useRef<string | null>(null);

	const { data: user, isLoading: isUserLoading } = useCurrentUser();
	const workspaceId = user?.activeWorkspaceId ?? null;

	const {
		data: product,
		isLoading,
		isError,
		error,
		refetch,
	} = useProductQuery(workspaceId, productId);

	const closeDrawer = useCallback(() => {
		const qs = searchParams.toString();
		router.push(qs ? `/products?${qs}` : "/products", { scroll: false });
	}, [router, searchParams]);

	useEffect(() => {
		if (!isError || !error) return;
		const mapped = toProductApiError(error);
		if (
			mapped.kind === "not_found" &&
			handledNotFoundRef.current !== productId
		) {
			handledNotFoundRef.current = productId;
			toast.add({
				title: mapped.userMessage,
				type: "error",
			});
			closeDrawer();
		}
	}, [isError, error, productId, closeDrawer]);

	const showLoading = isUserLoading || (Boolean(workspaceId) && isLoading);
	const mappedError = isError && error ? toProductApiError(error) : null;

	return (
		<Sheet
			open
			onOpenChange={(nextOpen) => {
				if (!nextOpen) {
					closeDrawer();
				}
			}}
		>
			<SheetContent
				side="right"
				showCloseButton={!product}
				className="w-full! max-w-none! overflow-y-auto md:w-1/2!"
			>
				{showLoading ? (
					<div className="flex flex-col gap-6 p-6">
						<div className="flex flex-col gap-2">
							<Skeleton className="h-6 w-2/3" />
							<Skeleton className="h-4 w-1/3" />
						</div>
						<div className="grid grid-cols-2 gap-4">
							{["sk-1", "sk-2", "sk-3", "sk-4", "sk-5", "sk-6"].map((k) => (
								<div key={k} className="flex flex-col gap-1.5">
									<Skeleton className="h-3 w-16" />
									<Skeleton className="h-4 w-28" />
								</div>
							))}
						</div>
						<Skeleton className="h-40 w-full rounded-xl" />
					</div>
				) : mappedError ? (
					<div className="p-6">
						<SheetHeader className="p-0 pb-4">
							<SheetTitle>Product details</SheetTitle>
							<SheetDescription>Unable to load product</SheetDescription>
						</SheetHeader>
						<Empty className="py-12">
							<EmptyHeader>
								<EmptyTitle>Unable to load product</EmptyTitle>
								<EmptyDescription>{mappedError.userMessage}</EmptyDescription>
							</EmptyHeader>
							<EmptyContent>
								<Button
									type="button"
									variant="outline"
									onClick={() => refetch()}
								>
									<RefreshIcon className="size-4" />
									Retry
								</Button>
							</EmptyContent>
						</Empty>
					</div>
				) : product ? (
					<>
						<SheetHeader className="border-b border-border">
							<div className="flex items-center justify-between gap-4">
								<div className="min-w-0">
									<SheetTitle>{product.name}</SheetTitle>
									<SheetDescription>
										{product.brand.name} · {product.productCategory.name}
									</SheetDescription>
								</div>
								<div className="flex shrink-0 items-center gap-2">
									<Button
										nativeButton={false}
										variant="outline"
										size="sm"
										render={<Link href={`/products/${product.id}/edit`} />}
									>
										<EditIcon className="size-3.5" />
										Edit
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										aria-label="Close"
										onClick={closeDrawer}
									>
										<IconX className="size-4" />
									</Button>
								</div>
							</div>
						</SheetHeader>

						<div className="p-6">
							<ProductDetails product={product} />
						</div>
					</>
				) : null}
			</SheetContent>
		</Sheet>
	);
}

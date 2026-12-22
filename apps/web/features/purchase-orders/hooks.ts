"use client";

import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type {
	CreatePoItemInput,
	CreatePurchaseOrderInput,
	CreateSupplierInput,
	PoItemListQuery,
	PurchaseOrderListQuery,
	SupplierListQuery,
	UpdatePoItemInput,
	UpdatePurchaseOrderInput,
	UpdateSupplierInput,
	UpsertPoSettingsInput,
} from "@workspace/shared";
import {
	createPoItem,
	createPurchaseOrder,
	createSupplier,
	deletePoItem,
	deletePurchaseOrder,
	deleteSupplier,
	getPoSettings,
	getPurchaseOrder,
	getSupplier,
	listPoItems,
	listPurchaseOrders,
	listSuppliers,
	sendPurchaseOrder,
	updatePoItem,
	updatePurchaseOrder,
	updateSupplier,
	upsertPoSettings,
} from "./api";

export const poKeys = {
	all: (workspaceId: string) => ["purchase-orders", workspaceId] as const,
	suppliers: (workspaceId: string) =>
		[...poKeys.all(workspaceId), "suppliers"] as const,
	suppliersList: (workspaceId: string, query: SupplierListQuery) =>
		[...poKeys.suppliers(workspaceId), "list", query] as const,
	supplierDetail: (workspaceId: string, id: string) =>
		[...poKeys.suppliers(workspaceId), "detail", id] as const,
	items: (workspaceId: string) =>
		[...poKeys.all(workspaceId), "items"] as const,
	itemsList: (workspaceId: string, query: PoItemListQuery) =>
		[...poKeys.items(workspaceId), "list", query] as const,
	settings: (workspaceId: string) =>
		[...poKeys.all(workspaceId), "settings"] as const,
	ordersList: (workspaceId: string, query: PurchaseOrderListQuery) =>
		[...poKeys.all(workspaceId), "list", query] as const,
	orderDetail: (workspaceId: string, id: string) =>
		[...poKeys.all(workspaceId), "detail", id] as const,
};

// ============================================================================
// Suppliers
// ============================================================================

export function useSuppliersQuery(
	workspaceId: string | null,
	query: SupplierListQuery,
) {
	return useQuery({
		queryKey: poKeys.suppliersList(workspaceId ?? "", query),
		queryFn: () => listSuppliers(workspaceId ?? "", query),
		enabled: Boolean(workspaceId),
		placeholderData: keepPreviousData,
	});
}

export function useSupplierQuery(
	workspaceId: string | null,
	id: string | null,
) {
	return useQuery({
		queryKey: poKeys.supplierDetail(workspaceId ?? "", id ?? ""),
		queryFn: () => getSupplier(workspaceId ?? "", id ?? ""),
		enabled: Boolean(workspaceId && id),
	});
}

export function useCreateSupplierMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateSupplierInput) =>
			createSupplier(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.suppliers(workspaceId),
			});
		},
	});
}

export function useUpdateSupplierMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, input }: { id: string; input: UpdateSupplierInput }) =>
			updateSupplier(workspaceId, id, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.suppliers(workspaceId),
			});
		},
	});
}

export function useDeleteSupplierMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => deleteSupplier(workspaceId, id),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.suppliers(workspaceId),
			});
		},
	});
}

// ============================================================================
// PO Items
// ============================================================================

export function usePoItemsQuery(
	workspaceId: string | null,
	query: PoItemListQuery,
) {
	return useQuery({
		queryKey: poKeys.itemsList(workspaceId ?? "", query),
		queryFn: () => listPoItems(workspaceId ?? "", query),
		enabled: Boolean(workspaceId),
		placeholderData: keepPreviousData,
	});
}

export function useCreatePoItemMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreatePoItemInput) => createPoItem(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.items(workspaceId),
			});
		},
	});
}

export function useUpdatePoItemMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, input }: { id: string; input: UpdatePoItemInput }) =>
			updatePoItem(workspaceId, id, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.items(workspaceId),
			});
		},
	});
}

export function useDeletePoItemMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => deletePoItem(workspaceId, id),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.items(workspaceId),
			});
		},
	});
}

// ============================================================================
// PO Settings
// ============================================================================

export function usePoSettingsQuery(workspaceId: string | null) {
	return useQuery({
		queryKey: poKeys.settings(workspaceId ?? ""),
		queryFn: () => getPoSettings(workspaceId ?? ""),
		enabled: Boolean(workspaceId),
	});
}

export function useUpsertPoSettingsMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: UpsertPoSettingsInput) =>
			upsertPoSettings(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.all(workspaceId),
			});
		},
	});
}

// ============================================================================
// Purchase Orders
// ============================================================================

export function usePurchaseOrdersQuery(
	workspaceId: string | null,
	query: PurchaseOrderListQuery,
) {
	return useQuery({
		queryKey: poKeys.ordersList(workspaceId ?? "", query),
		queryFn: () => listPurchaseOrders(workspaceId ?? "", query),
		enabled: Boolean(workspaceId),
		placeholderData: keepPreviousData,
	});
}

export function usePurchaseOrderQuery(
	workspaceId: string | null,
	id: string | null,
) {
	return useQuery({
		queryKey: poKeys.orderDetail(workspaceId ?? "", id ?? ""),
		queryFn: () => getPurchaseOrder(workspaceId ?? "", id ?? ""),
		enabled: Boolean(workspaceId && id),
	});
}

export function useCreatePurchaseOrderMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreatePurchaseOrderInput) =>
			createPurchaseOrder(workspaceId, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.all(workspaceId),
			});
		},
	});
}

export function useUpdatePurchaseOrderMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			id,
			input,
		}: {
			id: string;
			input: UpdatePurchaseOrderInput;
		}) => updatePurchaseOrder(workspaceId, id, input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.all(workspaceId),
			});
		},
	});
}

export function useSendPurchaseOrderMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => sendPurchaseOrder(workspaceId, id),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.all(workspaceId),
			});
		},
	});
}

export function useDeletePurchaseOrderMutation(workspaceId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => deletePurchaseOrder(workspaceId, id),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: poKeys.all(workspaceId),
			});
		},
	});
}

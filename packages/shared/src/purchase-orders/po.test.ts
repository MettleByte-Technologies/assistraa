import { describe, expect, it } from "vitest";
import {
	buildPoKpis,
	buildPurchaseOrdersCsv,
	computeLineItemTotalCents,
	computePoTotals,
	computeValueChangePercent,
	formatPoNumber,
} from "./po.calc";
import {
	createPoItemSchema,
	createPurchaseOrderSchema,
	createSupplierSchema,
	upsertPoSettingsSchema,
} from "./po.schema";

describe("purchase-orders shared module", () => {
	it("computes line item and PO totals in integer cents", () => {
		expect(computeLineItemTotalCents(10, 1200)).toBe(12000);
		const totals = computePoTotals({
			lineItems: [
				{ quantity: 10, unitPriceCents: 1200 },
				{ quantity: 5, unitPriceCents: 500 },
			],
			shippingCostCents: 1500,
			dutyCents: 250,
			otherChargesCents: 100,
		});
		expect(totals).toEqual({
			subtotalCents: 14500,
			totalCents: 16350,
			totalUnits: 15,
		});
	});

	it("formats PO numbers with and without prefix", () => {
		expect(formatPoNumber("po-2026-", 34)).toBe("po-2026-34");
		expect(formatPoNumber(null, 34)).toBe("PO-34");
		expect(formatPoNumber("  ", 7)).toBe("PO-7");
	});

	it("computes month-over-month KPI percentage safely", () => {
		expect(computeValueChangePercent(15000, 10000)).toBe(50);
		expect(computeValueChangePercent(15000, 0)).toBeNull();
		const kpis = buildPoKpis({
			totalPosThisQuarter: 5,
			totalValueThisMonthCents: 12000,
			totalValueLastMonthCents: 10000,
			awaitingInvoiceCount: 2,
			unpaidAmountCents: 12000,
			unpaidCount: 2,
			inboundUnits: 100,
			pendingShipmentsCount: 1,
		});
		expect(kpis.valueChangePercent).toBe(20);
	});

	it("exports purchase orders CSV with formula neutralization", () => {
		const csv = buildPurchaseOrdersCsv([
			{
				id: "01950000-0000-7000-8000-000000000001",
				workspaceId: "01950000-0000-7000-8000-000000000002",
				poNumber: "PO-101",
				supplierId: "01950000-0000-7000-8000-000000000003",
				supplierName: "=EvilSupplier, Inc.",
				warehouseId: "01950000-0000-7000-8000-000000000004",
				warehouseName: "Main Warehouse",
				poDate: "2026-12-22",
				expectedDeliveryDate: null,
				subtotalCents: 12000,
				totalCents: 12000,
				invoiceAmountCents: 0,
				paidAmountCents: 0,
				reconStatus: "AWAITING",
				status: "SENT",
				currency: "USD",
				totalUnits: 10,
				createdAt: "2026-12-22T00:00:00.000Z",
				updatedAt: "2026-12-22T00:00:00.000Z",
			},
		]);
		const lines = csv.split("\r\n");
		expect(lines[0]).toBe(
			"PO Number,Supplier,PO Date,Delivery To,PO Amount,Invoice Amount,Paid,Recon,PO Status",
		);
		expect(lines[1]).toBe(
			'PO-101,"\'=EvilSupplier, Inc.",2026-12-22,Main Warehouse,120.00,0.00,0.00,AWAITING,SENT',
		);
	});

	it("validates supplier, item, settings, and PO creation schemas", () => {
		expect(
			createSupplierSchema.parse({
				name: "  Acme   Supply  ",
				code: "ACME-01",
				email: "Orders@Acme.com",
				phone: "+1 415 636 5123",
			}),
		).toMatchObject({
			name: "Acme Supply",
			email: "orders@acme.com",
			country: "US",
			currency: "USD",
			isActive: true,
		});

		expect(
			createPoItemSchema.parse({
				name: "Widget Pro",
				brandId: "01950000-0000-7000-8000-000000000001",
				itemCode: "ITEM-1",
				cogsCents: 1500,
			}),
		).toMatchObject({
			name: "Widget Pro",
			cogsCents: 1500,
		});

		expect(
			upsertPoSettingsSchema.parse({
				companyName: "Assistra LLC",
				addressLine: "123 Market St",
				poSenderEmail: "po@assistra.com",
			}),
		).toMatchObject({
			nextPoNumber: 1,
			nextInvoiceNumber: 1,
			defaultCurrency: "USD",
			invoiceTemplateStyle: "MODERN_TEAL",
		});

		expect(() =>
			createPurchaseOrderSchema.parse({
				supplierId: "01950000-0000-7000-8000-000000000001",
				warehouseId: "01950000-0000-7000-8000-000000000002",
				deliveryAddress: "123 Warehouse Rd",
				poDate: "2026-12-22",
				lineItems: [],
				paymentTerms: "NET_30",
				paymentMethod: "BANK_TRANSFER",
			}),
		).toThrow();
	});
});

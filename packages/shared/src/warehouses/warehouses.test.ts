import { describe, expect, it } from "vitest";
import { paginationQuerySchema } from "../api/pagination";
import {
	createWarehouseSchema,
	updateWarehouseSchema,
	warehouseListQuerySchema,
} from "./warehouses.schema";

const validCreate = {
	name: "  Main   Warehouse ",
	s2Code: " S2-01 ",
	address1: " 123 Market St ",
	pinCode: "94105",
	city: "San Francisco",
	state: "CA",
	country: "US",
};

describe("paginationQuerySchema", () => {
	it("applies defaults and validates bounds", () => {
		expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
		expect(paginationQuerySchema.parse({ page: "", pageSize: "" })).toEqual({
			page: 1,
			pageSize: 20,
		});
		expect(paginationQuerySchema.parse({ page: "2", pageSize: "100" })).toEqual(
			{ page: 2, pageSize: 100 },
		);
		expect(paginationQuerySchema.safeParse({ page: "0" }).success).toBe(false);
		expect(paginationQuerySchema.safeParse({ pageSize: "101" }).success).toBe(
			false,
		);
	});
});

describe("warehouse schemas", () => {
	it("parses required-only create and treats empty optional strings as undefined", () => {
		const parsed = createWarehouseSchema.parse({
			...validCreate,
			email: "   ",
			phone: "",
			contactPerson: "  ",
			address2: "",
			address3: " ",
		});

		expect(parsed).toEqual({
			name: "Main Warehouse",
			s2Code: "S2-01",
			address1: "123 Market St",
			pinCode: "94105",
			city: "San Francisco",
			state: "CA",
			country: "US",
			status: "ACTIVE",
			email: undefined,
			phone: undefined,
			contactPerson: undefined,
			address2: undefined,
			address3: undefined,
		});
	});

	it("lowercases email and validates phone, pinCode, s2Code, country", () => {
		const parsed = createWarehouseSchema.parse({
			...validCreate,
			email: "  OPS@Example.COM ",
			phone: "+1 (555) 123-4567",
		});
		expect(parsed.email).toBe("ops@example.com");
		expect(parsed.phone).toBe("+1 (555) 123-4567");

		expect(
			createWarehouseSchema.safeParse({ ...validCreate, s2Code: "   " })
				.success,
		).toBe(false);
		expect(
			createWarehouseSchema.safeParse({ ...validCreate, email: "bad-email" })
				.success,
		).toBe(false);
		expect(
			createWarehouseSchema.safeParse({ ...validCreate, phone: "123-abc" })
				.success,
		).toBe(false);
		expect(
			createWarehouseSchema.safeParse({ ...validCreate, pinCode: 94105 })
				.success,
		).toBe(false);
		expect(
			createWarehouseSchema.safeParse({ ...validCreate, country: "CA" })
				.success,
		).toBe(false);
	});

	it("supports partial update, requires >= 1 field, and clears optional fields with null or empty string", () => {
		expect(updateWarehouseSchema.safeParse({}).success).toBe(false);
		expect(updateWarehouseSchema.safeParse({ s2Code: "" }).success).toBe(false);

		const cleared = updateWarehouseSchema.parse({
			email: null,
			phone: "",
			contactPerson: "   ",
			address2: null,
			address3: "",
		});
		expect(cleared).toEqual({
			email: null,
			phone: null,
			contactPerson: null,
			address2: null,
			address3: null,
		});
	});

	it("parses warehouseListQuerySchema with optional status, search, and sorting", () => {
		expect(warehouseListQuerySchema.parse({})).toEqual({
			page: 1,
			pageSize: 20,
			search: undefined,
			status: undefined,
			sortBy: "name",
			sortOrder: "asc",
		});
		expect(
			warehouseListQuerySchema.parse({
				status: "INACTIVE",
				search: "  hub ",
				sortBy: "status",
				sortOrder: "desc",
				page: 2,
			}),
		).toEqual({
			page: 2,
			pageSize: 20,
			search: "hub",
			status: "INACTIVE",
			sortBy: "status",
			sortOrder: "desc",
		});
	});
});

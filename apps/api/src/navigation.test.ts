import {
	ALL_NAV_KEYS,
	getVisibleNavTree,
	NAVIGATION_TREE,
	type NavNode,
} from "@workspace/shared";
import { describe, expect, it } from "vitest";

function flattenKeys(nodes: readonly NavNode[]): string[] {
	const keys: string[] = [];
	for (const node of nodes) {
		keys.push(node.key);
		if (node.children) {
			keys.push(...flattenKeys(node.children));
		}
	}
	return keys;
}

describe("navigation config & visibility", () => {
	it("exports unique keys across the entire navigation tree", () => {
		const unique = new Set(ALL_NAV_KEYS);
		expect(unique.size).toBe(ALL_NAV_KEYS.length);
		expect(ALL_NAV_KEYS).toContain("popover.workspaces");
		expect(ALL_NAV_KEYS).toContain("strategy.opportunity");
		expect(ALL_NAV_KEYS).toContain("ecommerce.purchase-orders.items");
		expect(ALL_NAV_KEYS).toContain("platform.photo-studio.brand-assets");
		expect(ALL_NAV_KEYS).toContain("support.help-desks");
	});

	it("hiding a group hides all of its children without mutating the source tree", () => {
		const visible = getVisibleNavTree(["strategy"], "ORGANIZATION");
		const keys = flattenKeys(visible);

		expect(keys).not.toContain("strategy");
		expect(keys).not.toContain("strategy.goals");
		expect(keys).not.toContain("strategy.opportunity");
		expect(keys).not.toContain("strategy.insights");
		expect(keys).toContain("ecommerce");
		expect(flattenKeys(NAVIGATION_TREE)).toContain("strategy.goals");
	});

	it("hiding a child hides only itself and keeps its group and siblings", () => {
		const visible = getVisibleNavTree(["strategy.insights"], "ORGANIZATION");
		const keys = flattenKeys(visible);

		expect(keys).toContain("strategy");
		expect(keys).toContain("strategy.goals");
		expect(keys).toContain("strategy.opportunity");
		expect(keys).not.toContain("strategy.insights");
	});

	it("ignores unknown keys in the hidden list", () => {
		const baseline = getVisibleNavTree([], "ORGANIZATION");
		const withUnknown = getVisibleNavTree(
			["does.not.exist", "another.fake.key"],
			"ORGANIZATION",
		);

		expect(flattenKeys(withUnknown)).toEqual(flattenKeys(baseline));
	});

	it("handles a parent with nested children", () => {
		const hiddenParent = getVisibleNavTree(
			["ecommerce.purchase-orders"],
			"ORGANIZATION",
		);
		const hiddenParentKeys = flattenKeys(hiddenParent);

		expect(hiddenParentKeys).toContain("ecommerce");
		expect(hiddenParentKeys).not.toContain("ecommerce.purchase-orders");
		expect(hiddenParentKeys).not.toContain("ecommerce.purchase-orders.items");
		expect(hiddenParentKeys).not.toContain(
			"ecommerce.purchase-orders.supplier",
		);
		expect(hiddenParentKeys).toContain("ecommerce.reports");

		const hiddenChild = getVisibleNavTree(
			["ecommerce.purchase-orders.items"],
			"ORGANIZATION",
		);
		const hiddenChildKeys = flattenKeys(hiddenChild);

		expect(hiddenChildKeys).toContain("ecommerce.purchase-orders");
		expect(hiddenChildKeys).not.toContain("ecommerce.purchase-orders.items");
		expect(hiddenChildKeys).toContain("ecommerce.purchase-orders.supplier");
	});

	it("filters requiresAccountType items for INDIVIDUAL accounts", () => {
		const individualKeys = flattenKeys(getVisibleNavTree([], "INDIVIDUAL"));
		const orgKeys = flattenKeys(getVisibleNavTree([], "ORGANIZATION"));

		expect(individualKeys).not.toContain("popover.workspaces");
		expect(individualKeys).toContain("popover.context-intelligence");
		expect(individualKeys).toContain("popover.profile");
		expect(orgKeys).toContain("popover.workspaces");
	});

	it("does not hide non-toggleable items even if present in hiddenKeys", () => {
		const keys = flattenKeys(
			getVisibleNavTree(
				["support", "support.user-guides", "popover", "popover.settings"],
				"ORGANIZATION",
			),
		);

		expect(keys).toContain("support");
		expect(keys).toContain("support.user-guides");
		expect(keys).toContain("popover");
		expect(keys).toContain("popover.settings");
	});
});

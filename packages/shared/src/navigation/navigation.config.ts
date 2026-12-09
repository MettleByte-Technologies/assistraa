import type { AccountType } from "../users/users.enums";

export interface NavNode {
	readonly key: string;
	readonly label: string;
	readonly toggleable: boolean;
	readonly children?: readonly NavNode[];
	readonly requiresAccountType?: AccountType;
}

export const POPOVER_NAVIGATION: NavNode = {
	key: "popover",
	label: "User",
	toggleable: false,
	children: [
		{
			key: "popover.workspaces",
			label: "Manage workspace",
			toggleable: false,
			requiresAccountType: "ORGANIZATION",
		},
		{
			key: "popover.context-intelligence",
			label: "Context Intelligence",
			toggleable: false,
		},
		{
			key: "popover.users",
			label: "Add users",
			toggleable: false,
		},
		{
			key: "popover.settings",
			label: "Settings",
			toggleable: false,
		},
		{
			key: "popover.profile",
			label: "Profile",
			toggleable: false,
		},
	],
};

export const SIDEBAR_NAVIGATION: readonly NavNode[] = [
	{
		key: "strategy",
		label: "STRATEGY",
		toggleable: true,
		children: [
			{
				key: "strategy.goals",
				label: "Goals",
				toggleable: true,
			},
			{
				key: "strategy.opportunity",
				label: "Opportunities",
				toggleable: true,
			},
			{
				key: "strategy.insights",
				label: "Insights",
				toggleable: true,
			},
		],
	},
	{
		key: "ecommerce",
		label: "E-COMMERCE",
		toggleable: true,
		children: [
			{
				key: "ecommerce.products",
				label: "Products",
				toggleable: true,
			},
			{
				key: "ecommerce.warehouse",
				label: "Warehouse",
				toggleable: true,
			},
			{
				key: "ecommerce.inventory",
				label: "Inventory",
				toggleable: true,
			},
			{
				key: "ecommerce.margin",
				label: "Margin",
				toggleable: true,
			},
			{
				key: "ecommerce.purchase-orders",
				label: "Purchase Orders",
				toggleable: true,
				children: [
					{
						key: "ecommerce.purchase-orders.items",
						label: "PO Items",
						toggleable: true,
					},
					{
						key: "ecommerce.purchase-orders.supplier",
						label: "Supplier",
						toggleable: true,
					},
				],
			},
			{
				key: "ecommerce.reports",
				label: "Reports",
				toggleable: true,
			},
		],
	},
	{
		key: "platform",
		label: "PLATFORM",
		toggleable: true,
		children: [
			{
				key: "platform.tasks",
				label: "Tasks",
				toggleable: true,
			},
			{
				key: "platform.integrations",
				label: "Integrations",
				toggleable: true,
			},
			{
				key: "platform.social-media",
				label: "Social Media",
				toggleable: true,
			},
			{
				key: "platform.photo-studio",
				label: "Photo studio",
				toggleable: true,
				children: [
					{
						key: "platform.photo-studio.brand-assets",
						label: "Brand assets",
						toggleable: true,
					},
				],
			},
		],
	},
	{
		key: "support",
		label: "SUPPORT",
		toggleable: false,
		children: [
			{
				key: "support.user-guides",
				label: "User guides",
				toggleable: false,
			},
			{
				key: "support.help-desks",
				label: "Help desks",
				toggleable: false,
			},
		],
	},
];

export const NAVIGATION_TREE: readonly NavNode[] = [
	POPOVER_NAVIGATION,
	...SIDEBAR_NAVIGATION,
];

function collectKeys(nodes: readonly NavNode[]): string[] {
	const keys: string[] = [];
	for (const node of nodes) {
		keys.push(node.key);
		if (node.children) {
			keys.push(...collectKeys(node.children));
		}
	}
	return keys;
}

export const ALL_NAV_KEYS: readonly string[] = collectKeys(NAVIGATION_TREE);

/**
 * Returns the visible navigation tree for a user's hidden keys and account type.
 * Hiding a toggleable parent/group excludes its entire subtree without mutating
 * the source config or the children's own hidden state. Unknown keys are ignored.
 */
export function getVisibleNavTree(
	hiddenKeys: readonly string[],
	accountType?: AccountType,
	nodes: readonly NavNode[] = NAVIGATION_TREE,
): NavNode[] {
	const hiddenSet = new Set(hiddenKeys);

	function filterNodes(items: readonly NavNode[]): NavNode[] {
		const visible: NavNode[] = [];
		for (const node of items) {
			if (node.toggleable && hiddenSet.has(node.key)) {
				continue;
			}
			if (
				node.requiresAccountType &&
				accountType !== node.requiresAccountType
			) {
				continue;
			}
			if (node.children) {
				visible.push({
					...node,
					children: filterNodes(node.children),
				});
			} else {
				visible.push(node);
			}
		}
		return visible;
	}

	return filterNodes(nodes);
}

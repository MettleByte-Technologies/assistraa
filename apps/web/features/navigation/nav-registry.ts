import {
	Book1Icon,
	ClipboardTextIcon,
	CodeIcon,
	CupIcon,
	DesigntoolsIcon,
	DocumentIcon,
	FingerScanIcon,
	GraphIcon,
	Home2Icon,
	HomeHashtagIcon,
	Icon3dcubeIcon,
	LampChargeIcon,
	LikeTagIcon,
	MessageText1Icon,
	MessageTextIcon,
	Setting2Icon,
	TagIcon,
	TaskSquareIcon,
	UserAddIcon,
	UserIcon,
	VideoPlayIcon,
} from "@assistra/icons";
import type { ComponentType, SVGProps } from "react";
import { ProductBoxIcon } from "./components/product-box-icon";

export type NavIcon = ComponentType<SVGProps<SVGSVGElement>>;

export interface NavMeta {
	href: string;
	icon: NavIcon;
}

/**
 * Web-app-only mapping from stable @workspace/shared navigation keys
 * to Next.js routes and @assistra/icons components.
 */
export const NAV_META: Record<string, NavMeta> = {
	"strategy.goals": {
		href: "/goals",
		icon: CupIcon,
	},
	"strategy.opportunity": {
		href: "/opportunities",
		icon: DesigntoolsIcon,
	},
	"strategy.insights": {
		href: "/insights",
		icon: LampChargeIcon,
	},
	"ecommerce.products": {
		href: "/products",
		icon: ProductBoxIcon,
	},
	"ecommerce.warehouse": {
		href: "/warehouse",
		icon: HomeHashtagIcon,
	},
	"ecommerce.inventory": {
		href: "/inventory",
		icon: ClipboardTextIcon,
	},
	"ecommerce.margin": {
		href: "/margin",
		icon: GraphIcon,
	},
	"ecommerce.purchase-orders": {
		href: "/purchase-orders",
		icon: DocumentIcon,
	},
	"ecommerce.purchase-orders.items": {
		href: "/purchase-orders/items",
		icon: TagIcon,
	},
	"ecommerce.purchase-orders.supplier": {
		href: "/purchase-orders/suppliers",
		icon: Icon3dcubeIcon,
	},
	"ecommerce.reports": {
		href: "/reports",
		icon: MessageTextIcon,
	},
	"platform.tasks": {
		href: "/tasks",
		icon: TaskSquareIcon,
	},
	"platform.integrations": {
		href: "/integrations",
		icon: CodeIcon,
	},
	"platform.social-media": {
		href: "/social-media",
		icon: LikeTagIcon,
	},
	"platform.photo-studio": {
		href: "/photo-studio",
		icon: VideoPlayIcon,
	},
	"platform.photo-studio.brand-assets": {
		href: "/photo-studio/brand-assets",
		icon: Icon3dcubeIcon,
	},
	"support.user-guides": {
		href: "/user-guides",
		icon: Book1Icon,
	},
	"support.help-desks": {
		href: "/help-desks",
		icon: MessageText1Icon,
	},
	"popover.workspaces": {
		href: "/workspace",
		icon: Home2Icon,
	},
	"popover.context-intelligence": {
		href: "/context-intelligence",
		icon: FingerScanIcon,
	},
	"popover.users": {
		href: "/users",
		icon: UserAddIcon,
	},
	"popover.settings": {
		href: "/settings",
		icon: Setting2Icon,
	},
	"popover.profile": {
		href: "/profile",
		icon: UserIcon,
	},
};

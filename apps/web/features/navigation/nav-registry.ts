import {
	Book1Icon,
	Box1Icon,
	BuildingIcon,
	Buildings2Icon,
	ClipboardTextIcon,
	CodeIcon,
	CpuChargeIcon,
	CpuSettingIcon,
	CupIcon,
	DesigntoolsIcon,
	DocumentFavoriteIcon,
	DocumentIcon,
	GraphIcon,
	Icon3dcubeIcon,
	ImageIcon,
	InfoCircleIcon,
	LampChargeIcon,
	LikeTagIcon,
	MessageTextIcon,
	TagIcon,
	TaskSquareIcon,
	UserAddIcon,
	UserIcon,
} from "@assistra/icons";
import type { ComponentType, SVGProps } from "react";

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
		icon: Box1Icon,
	},
	"ecommerce.warehouse": {
		href: "/warehouse",
		icon: BuildingIcon,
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
		icon: DocumentFavoriteIcon,
	},
	"platform.photo-studio.brand-assets": {
		href: "/photo-studio/brand-assets",
		icon: ImageIcon,
	},
	"support.user-guides": {
		href: "/user-guides",
		icon: Book1Icon,
	},
	"support.help-desks": {
		href: "/help-desks",
		icon: InfoCircleIcon,
	},
	"popover.workspaces": {
		href: "/workspaces",
		icon: Buildings2Icon,
	},
	"popover.context-intelligence": {
		href: "/context-intelligence",
		icon: CpuChargeIcon,
	},
	"popover.users": {
		href: "/users",
		icon: UserAddIcon,
	},
	"popover.settings": {
		href: "/settings",
		icon: CpuSettingIcon,
	},
	"popover.profile": {
		href: "/profile",
		icon: UserIcon,
	},
};

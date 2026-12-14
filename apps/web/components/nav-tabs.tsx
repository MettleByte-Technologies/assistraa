"use client";

import { cn } from "@workspace/ui/lib/utils";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavTabItem {
	label: string;
	href: string;
}

export interface NavTabValueItem<TValue extends string = string> {
	label: string;
	value: TValue;
}

type NavTabsProps<TValue extends string = string> =
	| {
			items: readonly NavTabItem[];
			value?: never;
			onValueChange?: never;
			ariaLabel?: string;
			layoutId?: string;
			fullWidth?: boolean;
			className?: string;
	  }
	| {
			items: readonly NavTabValueItem<TValue>[];
			value: TValue;
			onValueChange: (value: TValue) => void;
			ariaLabel?: string;
			layoutId?: string;
			fullWidth?: boolean;
			className?: string;
	  };

const TAB_ITEM_BASE =
	"relative inline-flex h-[2.25rem] items-center justify-center rounded-[26px] px-4 text-sm font-medium whitespace-nowrap transition-colors";

export function NavTabs<TValue extends string = string>(
	props: NavTabsProps<TValue>,
) {
	const {
		ariaLabel = "Page navigation",
		layoutId = "nav-tabs-active",
		fullWidth = false,
		className,
	} = props;
	const pathname = usePathname();

	const activePill = (
		<motion.span
			layoutId={layoutId}
			transition={{
				type: "spring",
				stiffness: 420,
				damping: 34,
			}}
			className="absolute inset-0 rounded-[26px] bg-card shadow-xs"
		/>
	);

	if (props.onValueChange !== undefined) {
		const { items, value, onValueChange } = props;
		return (
			<div
				role="tablist"
				aria-label={ariaLabel}
				className={cn(
					"items-center rounded-[1.5rem] bg-muted p-[2px]",
					fullWidth ? "flex w-full" : "inline-flex w-fit",
					className,
				)}
			>
				<div
					className={cn(
						"flex items-center rounded-[26px]",
						fullWidth && "w-full",
					)}
				>
					{items.map((tab) => {
						const isActive = value === tab.value;
						return (
							<button
								key={tab.value}
								type="button"
								role="tab"
								aria-selected={isActive}
								onClick={() => onValueChange(tab.value)}
								className={cn(
									TAB_ITEM_BASE,
									fullWidth && "flex-1 px-2",
									isActive
										? "text-primary"
										: "text-muted-foreground hover:text-foreground",
								)}
							>
								{isActive ? activePill : null}
								<span className="relative z-10">{tab.label}</span>
							</button>
						);
					})}
				</div>
			</div>
		);
	}

	return (
		<nav
			aria-label={ariaLabel}
			className={cn(
				"items-center rounded-[1.5rem] bg-muted p-[2px]",
				fullWidth ? "flex w-full" : "inline-flex w-fit",
				className,
			)}
		>
			<div
				className={cn(
					"flex items-center rounded-[26px]",
					fullWidth && "w-full",
				)}
			>
				{props.items.map((tab) => {
					const isActive = pathname === tab.href;
					return (
						<Link
							key={tab.href}
							href={tab.href}
							aria-current={isActive ? "page" : undefined}
							className={cn(
								TAB_ITEM_BASE,
								fullWidth && "flex-1 px-2",
								isActive
									? "text-primary"
									: "text-muted-foreground hover:text-foreground",
							)}
						>
							{isActive ? activePill : null}
							<span className="relative z-10">{tab.label}</span>
						</Link>
					);
				})}
			</div>
		</nav>
	);
}

"use client";

import { cn } from "@workspace/ui/lib/utils";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavTabItem {
	label: string;
	href: string;
}

interface NavTabsProps {
	items: readonly NavTabItem[];
	ariaLabel?: string;
	layoutId?: string;
	className?: string;
}

export function NavTabs({
	items,
	ariaLabel = "Page navigation",
	layoutId = "nav-tabs-active",
	className,
}: NavTabsProps) {
	const pathname = usePathname();

	return (
		<nav
			aria-label={ariaLabel}
			className={cn(
				"inline-flex w-fit items-center rounded-[1.5rem] bg-muted p-[2px]",
				className,
			)}
		>
			<div className="flex items-center rounded-[26px]">
				{items.map((tab) => {
					const isActive = pathname === tab.href;
					return (
						<Link
							key={tab.href}
							href={tab.href}
							aria-current={isActive ? "page" : undefined}
							className={cn(
								"relative inline-flex h-[2.25rem] items-center justify-center rounded-[26px] px-4 text-sm font-medium whitespace-nowrap transition-colors",
								isActive
									? "text-primary"
									: "text-muted-foreground hover:text-foreground",
							)}
						>
							{isActive ? (
								<motion.span
									layoutId={layoutId}
									transition={{
										type: "spring",
										stiffness: 420,
										damping: 34,
									}}
									className="absolute inset-0 rounded-[26px] bg-white shadow-xs"
								/>
							) : null}
							<span className="relative z-10">{tab.label}</span>
						</Link>
					);
				})}
			</div>
		</nav>
	);
}

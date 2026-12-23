"use client";

import { Button } from "@workspace/ui/components/button";
import { motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useUser } from "@/providers/user-provider";
import { ScrollLink } from "../motion";

const NAV_LINKS = [
	{ label: "Home", href: "#" },
	{ label: "Solution", href: "#platform" },
	{ label: "Resources", href: "#try-it" },
	{ label: "Company", href: "#how-it-works" },
	{ label: "Pricing", href: "#stats" },
	{ label: "Contact", href: "#footer" },
];

export function LandingNavbar() {
	const { user } = useUser();
	const dashboardHref = user?.onboardingCompleted ? "/products" : "/onboarding";

	return (
		<motion.header
			initial={{ opacity: 0, y: -10 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
			className="sticky top-0 z-50 w-full border-b border-white/10 bg-[#10343a]"
		>
			<div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between px-[18px] py-[14px] md:flex-nowrap md:px-8 md:py-[18px]">
				<Link
					href="/"
					className="inline-flex items-center focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68]"
					aria-label="Assistra Home"
				>
					<Image
						src="/white_logo_name.svg"
						alt="Assistra"
						width={132}
						height={27}
						priority
						className="h-7 w-auto"
					/>
				</Link>

				<nav
					aria-label="Primary"
					className="order-3 flex flex-1 basis-full flex-wrap justify-center gap-x-4 gap-y-2 pt-2 md:order-none md:basis-auto md:gap-[26px] md:pt-0"
				>
					{NAV_LINKS.map((item) => (
						<ScrollLink
							key={item.label}
							href={item.href}
							className="text-[13px] font-medium text-[#d4e0e1] transition-opacity hover:text-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68]"
						>
							{item.label}
						</ScrollLink>
					))}
				</nav>

				<div className="ml-auto flex items-center gap-3 md:ml-0 md:gap-[18px]">
					{user ? (
						<motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
							<Button
								render={<Link href={dashboardHref} />}
								nativeButton={false}
								className="min-h-[44px] rounded-[9px] border-0 bg-[#f2cc68] px-5 py-2.5 text-sm font-semibold text-[#183c42] shadow-none hover:bg-[#f7d985] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68] focus-visible:ring-0"
							>
								Go to Dashboard
							</Button>
						</motion.div>
					) : (
						<>
							<Link
								href="/login"
								className="text-sm font-semibold text-[#f7fbfb] transition-opacity hover:opacity-85 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68]"
							>
								Sign in
							</Link>
							<motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
								<Button
									render={<Link href="/signup" />}
									nativeButton={false}
									className="min-h-[44px] rounded-[9px] border-0 bg-[#f2cc68] px-5 py-2.5 text-sm font-semibold text-[#183c42] shadow-none hover:bg-[#f7d985] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68] focus-visible:ring-0"
								>
									Start Free
								</Button>
							</motion.div>
						</>
					)}
				</div>
			</div>
		</motion.header>
	);
}

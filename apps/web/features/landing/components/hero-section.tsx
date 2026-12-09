"use client";

import { PlayIcon } from "@assistra/icons";
import { Button } from "@workspace/ui/components/button";
import { motion } from "motion/react";
import Link from "next/link";
import { ScrollLink } from "../motion";

const HERO_EASE = [0.22, 1, 0.36, 1] as const;

export function HeroSection() {
	return (
		<section className="w-full bg-[#10343a] text-[#f7fbfb]">
			<div className="mx-auto max-w-[1184px] px-5 pt-12 pb-14 text-left sm:px-[22px] sm:pt-[60px] sm:pb-16 lg:px-7 lg:pt-[76px] lg:pb-[84px]">
				<motion.div
					initial={{ opacity: 0, y: 12 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.45, ease: HERO_EASE }}
					className="mb-[22px] inline-flex items-center gap-2 text-[13px] font-medium text-[#cfddde]"
				>
					<span
						aria-hidden="true"
						className="inline-block size-1.5 rounded-full bg-[#f2cc68]"
					/>
					Now syncing Amazon, Shopify &amp; Walmart
				</motion.div>

				<motion.h1
					initial={{ opacity: 0, y: 18 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.55, delay: 0.08, ease: HERO_EASE }}
					className="mb-[22px] max-w-[760px] text-[clamp(38px,6vw,72px)] leading-[1.04] font-semibold tracking-[-0.045em] text-[#f7fbfb]"
				>
					Your next <span className="text-[#f2cc68]">$200K</span>
					<br />
					is already in
					<br />
					your catalog.
				</motion.h1>

				<motion.p
					initial={{ opacity: 0, y: 18 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.55, delay: 0.16, ease: HERO_EASE }}
					className="mb-7 max-w-[650px] text-[15px] leading-[1.75] text-[#b6c8ca] sm:text-base"
				>
					Type any product below and watch Assistra write an Amazon-worthy
					title, generate a studio image brief, build an AI-optimized FAQ, and
					craft platform-native social posts — in seconds. Then imagine that
					running across your entire catalog, automatically.
				</motion.p>

				<motion.div
					initial={{ opacity: 0, y: 16 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.5, delay: 0.24, ease: HERO_EASE }}
					className="flex flex-wrap justify-start gap-3"
				>
					<motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
						<Button
							render={<Link href="/signup" />}
							nativeButton={false}
							className="min-h-[44px] rounded-[9px] border-0 bg-[#f2cc68] px-8 py-3.5 text-[15px] font-semibold text-[#183c42] shadow-none hover:bg-[#f7d985] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68] focus-visible:ring-0"
						>
							Start free
						</Button>
					</motion.div>
					<motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
						<Button
							render={<ScrollLink href="#platform" />}
							nativeButton={false}
							variant="outline"
							className="min-h-[44px] rounded-[9px] border-[#e6f3f4]/38 bg-transparent px-8 py-3.5 text-[15px] font-semibold text-[#f7fbfb] shadow-none hover:bg-white/8 hover:text-[#f7fbfb] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68] focus-visible:ring-0"
						>
							<PlayIcon className="size-4" />
							Watch demo
						</Button>
					</motion.div>
				</motion.div>
			</div>
		</section>
	);
}

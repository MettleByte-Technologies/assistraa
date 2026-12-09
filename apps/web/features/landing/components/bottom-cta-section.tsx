"use client";

import { Button } from "@workspace/ui/components/button";
import { motion } from "motion/react";
import Link from "next/link";

export function BottomCtaSection() {
	return (
		<section id="bottom-cta" className="bg-white px-5 pt-5 pb-20">
			<div className="mx-auto max-w-[1184px] sm:px-[22px] lg:px-7">
				<motion.div
					initial={{ opacity: 0, y: 24 }}
					whileInView={{ opacity: 1, y: 0 }}
					viewport={{ once: true, amount: 0.3 }}
					transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
					className="rounded-2xl bg-[#17464d] px-7 py-9 text-left text-white md:px-9 md:py-12"
				>
					<h2 className="mb-4 text-[clamp(30px,4vw,40px)] font-semibold tracking-[-0.03em]">
						Put your catalog on autopilot.
					</h2>
					<p className="mb-8 max-w-[560px] text-[15px] leading-[1.7] text-white/70">
						Start free. No card. Your first optimised listing ships in under 60
						seconds.
					</p>
					<div className="flex flex-col items-stretch justify-start gap-3 sm:flex-row sm:items-center">
						<motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
							<Button
								render={<Link href="/signup" />}
								nativeButton={false}
								className="min-h-[44px] w-full rounded-[9px] border-0 bg-[#f2cc68] px-7 py-3 text-sm font-semibold text-[#183c42] shadow-none hover:bg-[#f7d985] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68] focus-visible:ring-0 sm:w-auto"
							>
								Start free
							</Button>
						</motion.div>
						<motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
							<Button
								render={<Link href="#" />}
								nativeButton={false}
								variant="outline"
								className="min-h-[44px] w-full rounded-[9px] border-[#e6f3f4]/38 bg-transparent px-7 py-3 text-sm font-semibold text-[#f7fbfb] shadow-none hover:bg-white/8 hover:text-[#f7fbfb] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68] focus-visible:ring-0 sm:w-auto"
							>
								Book a demo
							</Button>
						</motion.div>
					</div>
				</motion.div>
			</div>
		</section>
	);
}

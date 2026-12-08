"use client";

import { Button } from "@workspace/ui/components/button";
import { motion } from "motion/react";
import { ScrollLink } from "../motion";

export function CtaBanner() {
	return (
		<section className="bg-[#f2f7f7] pb-20">
			<div className="mx-auto max-w-[1184px] px-5 sm:px-[22px] lg:px-7">
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					whileInView={{ opacity: 1, y: 0 }}
					viewport={{ once: true, amount: 0.3 }}
					transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
					className="flex flex-col items-start justify-between gap-5 rounded-[14px] border border-[#d4e3e4] bg-[#e3eeee] p-7 text-[#173d45] md:flex-row md:items-center md:gap-[30px] md:px-9 md:py-8"
				>
					<div>
						<h3 className="mb-2 text-[19px] font-semibold">
							Ready to run this on your entire catalog?
						</h3>
						<p className="text-sm leading-[1.6] text-[#49646a]">
							Connect your store and Assistra optimizes every product
							automatically — no manual work.
						</p>
					</div>
					<motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
						<Button
							render={<ScrollLink href="#bottom-cta" />}
							nativeButton={false}
							className="min-h-[44px] rounded-[9px] border-0 bg-[#2f7180] px-6 py-3 text-sm font-semibold whitespace-nowrap text-white shadow-none hover:bg-[#255e6b] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68] focus-visible:ring-0"
						>
							Start Free — No Card →
						</Button>
					</motion.div>
				</motion.div>
			</div>
		</section>
	);
}

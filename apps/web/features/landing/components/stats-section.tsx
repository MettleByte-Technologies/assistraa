"use client";

import { motion } from "motion/react";
import { RESULT_STATS } from "../landing-data";

export function StatsSection() {
	return (
		<section id="stats" className="bg-white pb-20">
			<div className="mx-auto max-w-[1184px] px-5 sm:px-[22px] lg:px-7">
				<motion.div
					initial={{ opacity: 0, y: 16 }}
					whileInView={{ opacity: 1, y: 0 }}
					viewport={{ once: true, amount: 0.3 }}
					transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
					className="mb-10 text-center"
				>
					<div className="mb-3 text-xs font-semibold tracking-[0.02em] text-[#567c82]">
						RESULT
					</div>
					<h2 className="text-[clamp(28px,3.5vw,36px)] font-semibold tracking-[-0.035em] text-[#173d45]">
						The kind of numbers that move a P&amp;L.
					</h2>
				</motion.div>

				<motion.div
					initial={{ opacity: 0, y: 20 }}
					whileInView={{ opacity: 1, y: 0 }}
					viewport={{ once: true, amount: 0.25 }}
					transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
					className="mx-auto grid max-w-[900px] grid-cols-2 overflow-hidden rounded-xl border border-[#dce7e8] bg-white shadow-[0_8px_24px_rgba(23,61,69,0.05)] md:grid-cols-4"
				>
					{RESULT_STATS.map((stat, idx) => (
						<motion.div
							key={stat.label}
							initial={{ opacity: 0, y: 12 }}
							whileInView={{ opacity: 1, y: 0 }}
							viewport={{ once: true, amount: 0.25 }}
							transition={{
								duration: 0.45,
								delay: 0.1 + idx * 0.07,
								ease: [0.22, 1, 0.36, 1],
							}}
							className={`border-[#dce7e8] px-[18px] py-[26px] text-center ${
								idx < 2 ? "border-b md:border-b-0" : ""
							} ${idx % 2 === 0 ? "border-r" : ""} ${
								idx < 3 ? "md:border-r" : ""
							}`}
						>
							<h4
								className={`mb-2 text-[28px] font-semibold ${
									stat.highlight ? "text-[#2f7180]" : "text-[#173d45]"
								}`}
							>
								{stat.value}
							</h4>
							<p className="text-[13px] text-[#49646a]">{stat.label}</p>
						</motion.div>
					))}
				</motion.div>
			</div>
		</section>
	);
}

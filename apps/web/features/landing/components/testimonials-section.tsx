"use client";

import { motion } from "motion/react";
import { TESTIMONIALS } from "../landing-data";

export function TestimonialsSection() {
	return (
		<section className="bg-white pt-5 pb-16 lg:pb-[88px]">
			<div className="mx-auto max-w-[1184px] px-5 sm:px-[22px] lg:px-7">
				<motion.div
					initial={{ opacity: 0, y: 16 }}
					whileInView={{ opacity: 1, y: 0 }}
					viewport={{ once: true, amount: 0.3 }}
					transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
					className="mb-10 text-center"
				>
					<div className="mb-3 text-xs font-semibold tracking-[0.02em] text-[#567c82]">
						RESULT THAT MATTER
					</div>
					<h2 className="text-[clamp(32px,4vw,44px)] leading-[1.12] font-semibold tracking-[-0.035em] text-[#173d45]">
						Real businesses.
						<br />
						<em className="font-semibold italic">Real numbers.</em>
					</h2>
				</motion.div>

				<div className="grid grid-cols-1 gap-[18px] md:grid-cols-3">
					{TESTIMONIALS.map((item, idx) => (
						<motion.div
							key={item.name}
							initial={{ opacity: 0, y: 20 }}
							whileInView={{ opacity: 1, y: 0 }}
							viewport={{ once: true, amount: 0.2 }}
							whileHover={{ y: -4 }}
							transition={{
								duration: 0.5,
								delay: idx * 0.08,
								ease: [0.22, 1, 0.36, 1],
							}}
							className="flex flex-col rounded-xl border border-[#dce7e8] bg-white p-[26px] shadow-[0_6px_20px_rgba(23,61,69,0.04)] transition-shadow hover:shadow-[0_14px_30px_rgba(23,61,69,0.08)]"
						>
							<div
								role="img"
								aria-label="5 out of 5 stars"
								className="mb-4 text-lg tracking-[1px] text-[#b58a28]"
							>
								★★★★★
							</div>
							<blockquote className="mb-6 flex-1 text-sm leading-[1.7] text-[#49646a]">
								&ldquo;{item.beforeBold}
								<strong className="font-semibold text-[#173d45]">
									{item.bold}
								</strong>
								{item.afterBold}&rdquo;
							</blockquote>
							<div className="flex items-center gap-3">
								<div className="flex size-10 items-center justify-center rounded-full bg-[#eaf2f2] text-sm font-bold text-[#52777d]">
									{item.initials}
								</div>
								<div>
									<h5 className="mb-0.5 text-sm font-bold text-[#173d45]">
										{item.name}
									</h5>
									<p className="text-xs text-[#597176]">{item.role}</p>
								</div>
							</div>
						</motion.div>
					))}
				</div>
			</div>
		</section>
	);
}

"use client";

import { motion, useInView } from "motion/react";
import { useRef } from "react";
import { HOW_IT_WORKS_STEPS } from "../landing-data";

const EASE = [0.22, 1, 0.36, 1] as const;

export function HowItWorksSection() {
	const sectionRef = useRef<HTMLDivElement>(null);
	const inView = useInView(sectionRef, { once: true, amount: 0.25 });

	return (
		<section id="how-it-works" className="bg-white pt-5 pb-20">
			<div className="mx-auto max-w-[1184px] px-5 sm:px-[22px] lg:px-7">
				<div
					ref={sectionRef}
					className="mx-auto max-w-[1200px] text-left md:text-center"
				>
					<motion.div
						initial={{ opacity: 0, y: 20, filter: "blur(6px)" }}
						animate={
							inView
								? { opacity: 1, y: 0, filter: "blur(0px)" }
								: { opacity: 0, y: 20, filter: "blur(6px)" }
						}
						transition={{ duration: 0.65, ease: EASE }}
						className="mb-3 text-center text-xs font-semibold tracking-[0.02em] text-[#567c82]"
					>
						HOW IT WORKS
					</motion.div>
					<motion.h2
						initial={{ opacity: 0, y: 20, filter: "blur(6px)" }}
						animate={
							inView
								? { opacity: 1, y: 0, filter: "blur(0px)" }
								: { opacity: 0, y: 20, filter: "blur(6px)" }
						}
						transition={{ duration: 0.65, delay: 0.08, ease: EASE }}
						className="mb-10 text-center text-[clamp(30px,4vw,42px)] leading-[1.2] font-semibold tracking-[-0.035em] text-[#173d45] md:mb-12"
					>
						Four steps. One afternoon.
					</motion.h2>

					<div className="relative flex flex-col items-start justify-between gap-[30px] md:flex-row md:gap-6 lg:gap-10">
						{/* Desktop horizontal connector line */}
						<motion.div
							aria-hidden="true"
							initial={{ scaleX: 0 }}
							animate={{ scaleX: inView ? 1 : 0 }}
							transition={{ duration: 0.75, delay: 0.28, ease: EASE }}
							className="absolute top-[27px] right-[108px] left-[108px] hidden h-0.5 origin-left bg-[#d8e5e6] md:block"
						/>
						{/* Mobile vertical connector line */}
						<motion.div
							aria-hidden="true"
							initial={{ scaleY: 0 }}
							animate={{ scaleY: inView ? 1 : 0 }}
							transition={{ duration: 0.75, delay: 0.28, ease: EASE }}
							className="absolute top-[23px] left-[22px] h-[calc(100%-46px)] w-0.5 origin-top bg-[#d8e5e6] sm:top-[27px] sm:left-[26px] sm:h-[calc(100%-54px)] md:hidden"
						/>

						{HOW_IT_WORKS_STEPS.map((step, index) => {
							const isLast = index === HOW_IT_WORKS_STEPS.length - 1;
							const circleDelay = 0.38 + index * 0.14;

							return (
								<div
									key={step.number}
									className="relative z-10 flex w-full flex-1 flex-row items-start gap-3.5 text-left sm:gap-[18px] md:flex-col md:items-center md:gap-0 md:text-center"
								>
									<motion.div
										initial={{ opacity: 0, scale: 0.4 }}
										animate={
											inView
												? { opacity: 1, scale: 1 }
												: { opacity: 0, scale: 0.4 }
										}
										transition={{
											type: "spring",
											stiffness: 260,
											damping: 20,
											delay: circleDelay,
										}}
										className={`relative flex size-[46px] shrink-0 items-center justify-center rounded-full border-[5px] border-white text-[17px] font-bold sm:size-[54px] sm:text-[19px] md:mb-[25px] ${
											isLast
												? "bg-[#f2cc68] text-[#173d45]"
												: "bg-[#2f7180] text-white"
										}`}
									>
										<span
											aria-hidden="true"
											className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-[#d8e5e6]"
										/>
										{step.number}
									</motion.div>

									<motion.div
										initial={{ opacity: 0, y: 14 }}
										animate={
											inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }
										}
										transition={{
											duration: 0.45,
											delay: circleDelay + 0.12,
											ease: EASE,
										}}
										className="flex-1"
									>
										<h3 className="mb-1.5 text-base font-semibold text-[#173d45] sm:text-lg md:mb-3">
											{step.title}
										</h3>
										<p className="text-[13px] leading-[1.6] text-[#49646a] sm:text-sm">
											{step.description}
										</p>
									</motion.div>
								</div>
							);
						})}
					</div>
				</div>
			</div>
		</section>
	);
}

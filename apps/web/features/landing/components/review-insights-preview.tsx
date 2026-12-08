"use client";

import {
	DocumentTextIcon,
	DollarCircleIcon,
	MessageTextIcon,
	StatusUpIcon,
} from "@assistra/icons";
import { motion, useInView } from "motion/react";
import { useRef } from "react";
import { useCountUp } from "../motion";

const SIDEBAR_ITEMS = [
	{ label: "Review Insights", icon: StatusUpIcon, active: true },
	{ label: "Listings", icon: DocumentTextIcon, active: false },
	{ label: "Margin", icon: DollarCircleIcon, active: false },
	{ label: "Social", icon: MessageTextIcon, active: false },
];

const FEEDBACK_THEMES = [
	{ name: "Value for money", pct: 78, color: "#1B9E6B", textColor: "#1B9E6B" },
	{ name: "Easy to use", pct: 65, color: "#35C77A", textColor: "#1B9E6B" },
	{ name: "Product quality", pct: 41, color: "#D9534F", textColor: "#D9534F" },
];

const RATING_DISTRIBUTION = [
	{ star: "5★", pct: 62, barColor: "#FAC858", textColor: "#587176" },
	{ star: "4★", pct: 23, barColor: "#FAC858", textColor: "#587176" },
	{ star: "3★", pct: 4, barColor: "#FAC858", textColor: "#587176" },
	{ star: "2★", pct: 4, barColor: "#FAC858", textColor: "#587176" },
	{ star: "1★", pct: 7, barColor: "#D9534F", textColor: "#D9534F" },
];

export function ReviewInsightsPreview() {
	const wrapRef = useRef<HTMLDivElement>(null);
	const inView = useInView(wrapRef, { amount: 0.2 });

	const sentiment = useCountUp({
		target: 85.6,
		active: inView,
		duration: 1100,
		decimals: 1,
	});
	const avgRating = useCountUp({
		target: 4.2,
		active: inView,
		duration: 1100,
		decimals: 1,
	});
	const atRisk = useCountUp({ target: 12, active: inView, duration: 1100 });
	const recovered = useCountUp({
		target: 8200,
		active: inView,
		duration: 1100,
	});

	return (
		<section id="insights" className="bg-[#10343a] pb-20">
			<div className="mx-auto max-w-[1184px] px-5 sm:px-[22px] lg:px-7">
				<motion.div
					ref={wrapRef}
					initial={{ opacity: 0, y: 24, scale: 0.985 }}
					whileInView={{ opacity: 1, y: 0, scale: 1 }}
					viewport={{ once: true, amount: 0.15 }}
					transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
					className="mx-auto max-w-[960px] overflow-hidden rounded-2xl bg-white text-left font-[family-name:var(--font-dm-sans)] text-[#3D3940] tabular-nums shadow-[0_44px_100px_-34px_rgba(0,0,0,0.32)]"
				>
					{/* Browser Topbar */}
					<div className="flex h-10 items-center gap-[7px] border-b border-[#ECEBEC] bg-[#F4F3F0] px-[15px]">
						<span className="size-[9px] rounded-full bg-[#E36873]" />
						<span className="size-[9px] rounded-full bg-[#FAC858]" />
						<span className="size-[9px] rounded-full bg-[#35C77A]" />
						<div className="flex-1 text-center font-mono text-xs text-[#9E9CA0]">
							app.assistra.ai/insights
						</div>
						<div className="flex items-center gap-1.5 text-xs font-semibold text-[#1B9E6B]">
							<span className="relative size-[7px]">
								<span className="absolute inset-0 rounded-full bg-[#35C77A]" />
								<span className="absolute inset-0 animate-ping rounded-full bg-[#35C77A] opacity-70" />
							</span>
							Live
						</div>
					</div>

					{/* Dashboard Layout */}
					<div className="grid grid-cols-1 sm:grid-cols-[184px_1fr]">
						<aside className="hidden border-r border-[#ECEBEC] bg-[#FAFAF8] px-3 py-4 sm:block">
							<div className="px-2 pb-2 text-[10px] font-semibold tracking-[0.02em] text-[#B7B4B8] uppercase">
								Workspace
							</div>
							{SIDEBAR_ITEMS.map((item) => {
								const Icon = item.icon;
								return (
									<div
										key={item.label}
										className={`mb-0.5 flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold ${
											item.active
												? "bg-[#EAF1F2] text-[#2C7381]"
												: "text-[#6E6A72]"
										}`}
									>
										<Icon className="size-3.5 shrink-0" />
										<span>{item.label}</span>
									</div>
								);
							})}
						</aside>

						<div className="p-[18px] sm:px-5 sm:py-[18px]">
							<div
								className={`mb-3.5 flex flex-col items-start justify-between gap-1 transition-all duration-500 sm:flex-row sm:items-center ${
									inView
										? "translate-y-0 opacity-100"
										: "translate-y-3 opacity-0"
								}`}
							>
								<div className="text-lg leading-[1.25] font-semibold tracking-[-0.02em] text-[#123A40]">
									Review Insights
								</div>
								<div className="text-xs text-[#62777b]">
									340 reviews · 291 products
								</div>
							</div>

							{/* 4 Stats */}
							<div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
								<div
									className={`rounded-[10px] border border-[#E4EEEF] bg-[#F7FAFA] px-3 py-[11px] transition-all duration-500 ${
										inView
											? "translate-y-0 opacity-100"
											: "translate-y-4 opacity-0"
									}`}
								>
									<div className="mb-1 text-xs font-medium text-[#5c7479]">
										Sentiment
									</div>
									<div className="text-[22px] leading-none font-semibold tracking-[-0.03em] text-[#1B9E6B] sm:text-2xl">
										{sentiment}%
									</div>
								</div>

								<div
									className={`rounded-[10px] border border-[#E4EEEF] bg-[#F7FAFA] px-3 py-[11px] transition-all delay-75 duration-500 ${
										inView
											? "translate-y-0 opacity-100"
											: "translate-y-4 opacity-0"
									}`}
								>
									<div className="mb-1 text-xs font-medium text-[#5c7479]">
										Avg rating
									</div>
									<div className="text-[22px] leading-none font-semibold tracking-[-0.03em] text-[#123A40] sm:text-2xl">
										{avgRating}
									</div>
								</div>

								<div
									className={`rounded-[10px] border border-[#F2D9D8] bg-[#FBF0F0] px-3 py-[11px] transition-all delay-150 duration-500 ${
										inView
											? "translate-y-0 opacity-100"
											: "translate-y-4 opacity-0"
									}`}
								>
									<div className="mb-1 text-xs font-medium text-[#5c7479]">
										At risk
									</div>
									<div className="text-[22px] leading-none font-semibold tracking-[-0.03em] text-[#D9534F] sm:text-2xl">
										{atRisk}
									</div>
								</div>

								<div
									className={`rounded-[10px] border border-[#F4E6C8] bg-[#FCF6EC] px-3 py-[11px] transition-all delay-200 duration-500 ${
										inView
											? "translate-y-0 opacity-100"
											: "translate-y-4 opacity-0"
									}`}
								>
									<div className="mb-1 text-xs font-medium text-[#5c7479]">
										Recovered
									</div>
									<div className="text-[22px] leading-none font-semibold tracking-[-0.03em] text-[#B67A12] sm:text-2xl">
										${recovered}
									</div>
								</div>
							</div>

							{/* Two Columns */}
							<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
								<div>
									<div className="mb-3 text-xs font-semibold text-[#45666d]">
										Feedback themes
									</div>
									{FEEDBACK_THEMES.map((theme) => (
										<div key={theme.name} className="mb-2.5">
											<div className="mb-1 flex justify-between text-[12.5px]">
												<span className="font-medium text-[#354e53]">
													{theme.name}
												</span>
												<span
													className="font-semibold"
													style={{ color: theme.textColor }}
												>
													{theme.pct}%
												</span>
											</div>
											<div className="h-[5px] overflow-hidden rounded-[3px] bg-[#EFEEEC]">
												<motion.div
													className="h-full rounded-[3px]"
													initial={{ width: "0%" }}
													animate={{ width: inView ? `${theme.pct}%` : "0%" }}
													transition={{
														duration: 0.95,
														ease: [0.22, 1, 0.36, 1],
													}}
													style={{ backgroundColor: theme.color }}
												/>
											</div>
										</div>
									))}
								</div>

								<div>
									<div className="mb-3 text-xs font-semibold text-[#45666d]">
										Rating distribution
									</div>
									{RATING_DISTRIBUTION.map((row) => (
										<div
											key={row.star}
											className="mb-1.5 flex items-center gap-2 text-[11px]"
										>
											<span className="w-4 text-[#587176]">{row.star}</span>
											<div className="h-1.5 flex-1 overflow-hidden rounded-[3px] bg-[#EFEEEC]">
												<motion.div
													className="h-full rounded-[3px]"
													initial={{ width: "0%" }}
													animate={{ width: inView ? `${row.pct}%` : "0%" }}
													transition={{
														duration: 0.95,
														ease: [0.22, 1, 0.36, 1],
													}}
													style={{ backgroundColor: row.barColor }}
												/>
											</div>
											<span
												className="w-[26px] text-right"
												style={{ color: row.textColor }}
											>
												{row.pct}%
											</span>
										</div>
									))}
								</div>
							</div>
						</div>
					</div>
				</motion.div>
			</div>
		</section>
	);
}

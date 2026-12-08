"use client";

import {
	CalendarIcon,
	CpuSettingIcon,
	CupIcon,
	DocumentTextIcon,
	EssetionalFlashIcon,
	EssetionalSendIcon,
	GalleryIcon,
	HeadphonesIcon,
	MagicpenIcon,
	PresentionChartIcon,
	SearchNormalIcon,
	TimeClockIcon,
} from "@assistra/icons";
import { AnimatePresence, motion, useInView } from "motion/react";
import { useRef, useState } from "react";
import { type PillarKey, PLATFORM_PILLARS } from "../landing-data";
import { useCountUp } from "../motion";

const PILLAR_ICONS: Record<
	PillarKey,
	React.ComponentType<{ className?: string }>
> = {
	strategy: PresentionChartIcon,
	execution: CpuSettingIcon,
	distribution: EssetionalSendIcon,
	visibility: SearchNormalIcon,
};

const PILLAR_CRUMB: Record<PillarKey, string> = {
	strategy: "Review Insights",
	execution: "Product Studio",
	distribution: "Social Distribution",
	visibility: "AI Visibility",
};

export function PlatformSection() {
	const [activePillar, setActivePillar] = useState<PillarKey>("strategy");
	const panelRef = useRef<HTMLDivElement>(null);
	const inView = useInView(panelRef, { once: true, amount: 0.2 });

	return (
		<section
			id="platform"
			className="bg-white py-16 text-[#173d45] lg:py-[88px]"
		>
			<div className="mx-auto max-w-[1184px] px-5 sm:px-[22px] lg:px-7">
				<div className="mb-9 max-w-[720px]">
					<h2 className="mb-4 text-[clamp(32px,4vw,44px)] leading-[1.12] font-semibold tracking-[-0.035em] text-[#173d45]">
						One platform. Every lever that grows your business.
					</h2>
					<p className="max-w-[500px] text-base leading-[1.7] text-[#49646a]">
						Strategy, execution, distribution, and AI visibility — each pillar
						targets a specific revenue or profit outcome. Together they
						compound.
					</p>
				</div>

				<div className="grid grid-cols-1 items-start gap-7 text-left font-[family-name:var(--font-dm-sans)] tabular-nums lg:grid-cols-[340px_1fr]">
					{/* Left Pillar Selector */}
					<div className="flex min-w-0 flex-col gap-3">
						{PLATFORM_PILLARS.map((pillar) => {
							const Icon = PILLAR_ICONS[pillar.key];
							const isActive = activePillar === pillar.key;

							return (
								<motion.button
									key={pillar.key}
									type="button"
									whileTap={{ scale: 0.985 }}
									onClick={() => setActivePillar(pillar.key)}
									className={`relative flex w-full cursor-pointer items-start gap-3.5 rounded-2xl border p-3.5 text-left transition-colors focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68] sm:p-[18px] ${
										isActive
											? "border-[#2C7381] bg-[#EAF1F2] shadow-[0_10px_26px_-16px_rgba(20,52,58,0.3)]"
											: "border-[#E9E8E6] bg-white hover:border-[#cddadd]"
									}`}
								>
									<div
										className={`flex size-10 flex-none items-center justify-center rounded-[11px] transition-colors ${
											isActive
												? "bg-[#2C7381] text-white"
												: "bg-[#EAF1F2] text-[#2C7381]"
										}`}
									>
										<Icon className="size-5" />
									</div>
									<div>
										<div className="mb-1 text-[15px] leading-[1.3] font-semibold tracking-[-0.015em] text-[#123A40] sm:text-base">
											{pillar.title}
										</div>
										<div className="text-[13px] leading-[1.6] text-[#52696e] sm:text-[13.5px]">
											{pillar.description}
										</div>
									</div>
								</motion.button>
							);
						})}
					</div>

					{/* Right Live Workspace Card */}
					<div ref={panelRef} className="min-w-0">
						<div className="min-w-0 overflow-hidden rounded-[18px] border border-[#E9E8E6] bg-white shadow-[0_22px_50px_-26px_rgba(20,52,58,0.32)]">
							<div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEBEC] px-5 py-[15px]">
								<div className="text-sm font-semibold">
									<span className="font-bold text-[#2C7381]">Assistra</span>{" "}
									<span className="text-[#CBC9C6]">/</span>{" "}
									<span className="text-[#123A40]">
										{PILLAR_CRUMB[activePillar]}
									</span>
								</div>

								{activePillar === "strategy" && (
									<div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1B9E6B]">
										<span className="size-[7px] rounded-full bg-[#35C77A]" />
										Live
									</div>
								)}
								{activePillar === "execution" && (
									<span className="flex items-center gap-1.5 rounded-full bg-[#EAF1F2] px-3 py-[5px] text-[11px] font-semibold whitespace-nowrap text-[#2C7381]">
										Building product…
									</span>
								)}
								{activePillar === "distribution" && (
									<span className="flex items-center gap-1.5 rounded-full bg-[#2C7381] px-3.5 py-[7px] text-[11.5px] font-semibold whitespace-nowrap text-white">
										<EssetionalSendIcon className="size-3.5" />
										Publish All (12)
									</span>
								)}
							</div>

							<AnimatePresence mode="wait">
								<motion.div
									key={activePillar}
									initial={{ opacity: 0, y: 10 }}
									animate={{ opacity: 1, y: 0 }}
									exit={{ opacity: 0, y: -8 }}
									transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
								>
									{activePillar === "strategy" && (
										<StrategyPanel active={inView} />
									)}
									{activePillar === "execution" && <ExecutionPanel />}
									{activePillar === "distribution" && (
										<DistributionPanel active={inView} />
									)}
									{activePillar === "visibility" && (
										<VisibilityPanel active={inView} />
									)}
								</motion.div>
							</AnimatePresence>
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}

function StrategyPanel({ active }: { active: boolean }) {
	const reviews = useCountUp({ target: 312, active, duration: 1000 });
	const sentiment = useCountUp({ target: 88, active, duration: 1000 });
	const rating = useCountUp({
		target: 4.3,
		active,
		duration: 1000,
		decimals: 1,
	});
	const shipping = useCountUp({ target: 87, active, duration: 1000 });
	const quality = useCountUp({ target: 91, active, duration: 1000 });
	const sizing = useCountUp({ target: 34, active, duration: 1000 });

	const rows = [
		{ name: "Fast shipping", pct: 87, display: shipping, action: false },
		{ name: "Product quality", pct: 91, display: quality, action: false },
		{ name: "Sizing consistency", pct: 34, display: sizing, action: true },
	];

	return (
		<div className="p-4 sm:p-5">
			<div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
				<div className="rounded-xl border border-[#E4EEEF] bg-[#F5F9F9] px-3.5 py-3">
					<div className="mb-1.5 text-[11.5px] font-semibold text-[#587176]">
						Reviews analysed
					</div>
					<div className="text-[22px] leading-none font-semibold tracking-[-0.03em] text-[#123A40] sm:text-[26px]">
						{reviews}
					</div>
				</div>
				<div className="rounded-xl border border-[#E4EEEF] bg-[#F5F9F9] px-3.5 py-3">
					<div className="mb-1.5 text-[11.5px] font-semibold text-[#587176]">
						Positive sentiment
					</div>
					<div className="text-[22px] leading-none font-semibold tracking-[-0.03em] text-[#123A40] sm:text-[26px]">
						{sentiment}%
					</div>
				</div>
				<div className="col-span-2 rounded-xl border border-[#E4EEEF] bg-[#F5F9F9] px-3.5 py-3 sm:col-span-1">
					<div className="mb-1.5 text-[11.5px] font-semibold text-[#587176]">
						Avg rating
					</div>
					<div className="text-[22px] leading-none font-semibold tracking-[-0.03em] text-[#123A40] sm:text-[26px]">
						{rating}
					</div>
				</div>
			</div>

			<div className="mb-3 text-[11.5px] font-semibold tracking-[0.015em] text-[#587176]">
				REVIEW INTELLIGENCE · 312 REVIEWS
			</div>

			<div className="space-y-2.5">
				{rows.map((r) => (
					<div key={r.name} className="flex items-center gap-3">
						<span className="w-24 flex-none text-xs font-medium text-[#40585d] sm:w-[132px] sm:text-[13px]">
							{r.name}
						</span>
						<div className="h-2 min-w-0 flex-1 overflow-hidden rounded-[5px] bg-[#EEEDEA]">
							<div
								className="h-full rounded-[5px] transition-all duration-1000 ease-out"
								style={{
									width: active ? `${r.pct}%` : "0%",
									backgroundColor: r.action ? "#D9534F" : "#1B9E6B",
								}}
							/>
						</div>
						<span className="w-7 flex-none text-right text-xs font-semibold text-[#123A40] sm:w-8 sm:text-[13px]">
							{r.display}
						</span>
						<span
							className={`flex-none rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
								r.action
									? "bg-[#FBEDEC] text-[#D9534F]"
									: "bg-[#E9F6EF] text-[#1B9E6B]"
							}`}
						>
							{r.action ? "Action" : "Positive"}
						</span>
					</div>
				))}
			</div>

			<div className="mt-4 flex flex-wrap items-start gap-3.5 rounded-[14px] border border-[#D4E7E5] bg-[#EAF3F2] px-[18px] py-4">
				<div className="flex size-[38px] flex-none items-center justify-center rounded-[11px] bg-[#2C7381] text-white">
					<MagicpenIcon className="size-[18px]" />
				</div>
				<div className="min-w-[200px] flex-1">
					<div className="mb-1 text-sm font-semibold text-[#123A40]">
						AI summary
					</div>
					<div className="mb-3 text-[13.5px] leading-[1.65] text-[#42615F]">
						34 reviews flag sizing issues. Updating the size guide could lift
						conversion by an estimated{" "}
						<strong className="font-semibold text-[#123A40]">+12%</strong>.
					</div>
					<button
						type="button"
						className="cursor-pointer rounded-full bg-[#2C7381] px-4 py-2 text-[12.5px] font-semibold text-white transition-all hover:-translate-y-0.5 hover:bg-[#123A40]"
					>
						Create opportunity →
					</button>
				</div>
			</div>
		</div>
	);
}

function ExecutionPanel() {
	const steps = [
		{ num: 1, title: "Basic Information", sub: "Identifiers & brand" },
		{ num: 2, title: "Product Descriptions", sub: "Written by AI" },
		{ num: 3, title: "Product Media", sub: "Studio images by AI" },
	];

	const fields = [
		{ label: "Product name", val: "Insulated Water Bottle 32oz" },
		{ label: "Brand", val: "Assistra" },
		{ label: "SKU · UPC", val: "AS-WB-32 · 0 841239 04521" },
		{ label: "ASIN", val: "B0C7XQ9F4L" },
	];

	const mediaItems = [
		{ id: "media-1", bg: "#EEF1F3" },
		{ id: "media-2", bg: "#F6EFE8" },
		{ id: "media-3", bg: "#EEF1F3" },
		{ id: "media-4", bg: "#EEF1F3" },
	];

	return (
		<div className="grid grid-cols-1 gap-5 p-4 sm:grid-cols-[150px_1fr] sm:p-5">
			<div className="flex flex-row flex-wrap gap-3 pt-1 sm:flex-col sm:gap-0">
				{steps.map((s, idx) => (
					<div key={s.num} className="flex items-start gap-3">
						<div className="flex flex-none flex-col items-center">
							<div className="flex size-[26px] items-center justify-center rounded-full bg-[#2C7381] text-[11px] font-bold text-white">
								{s.num}
							</div>
							{idx < steps.length - 1 && (
								<div className="hidden h-14 w-px bg-[#E2E0DC] sm:block" />
							)}
						</div>
						<div className="pt-0.5">
							<div className="text-[12.5px] font-bold text-[#123A40]">
								{s.title}
							</div>
							<div className="mt-0.5 text-[11px] text-[#9E9CA0]">{s.sub}</div>
						</div>
					</div>
				))}
			</div>

			<div className="min-w-0 space-y-2.5">
				<div className="rounded-xl border border-[#E9E8E6] p-4">
					<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
						<div className="text-sm font-bold text-[#123A40]">
							Basic information
						</div>
						<span className="rounded-full bg-[#E9F6EF] px-2.5 py-1 text-[11px] font-semibold text-[#1B9E6B]">
							Complete ✓
						</span>
					</div>
					<div className="space-y-2">
						{fields.map((f) => (
							<div
								key={f.label}
								className="flex flex-wrap items-center gap-2.5 rounded-[9px] border border-[#E9E8E6] bg-[#F7FAFA] px-3 py-2 text-[13px]"
							>
								<span className="w-[100px] flex-none font-medium text-[#587176]">
									{f.label}
								</span>
								<span className="font-semibold break-words text-[#123A40]">
									{f.val}
								</span>
							</div>
						))}
					</div>
				</div>

				<div className="rounded-xl border border-[#E9E8E6] p-4">
					<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
						<div className="text-sm font-bold text-[#123A40]">
							Product description
						</div>
						<span className="text-[11px] font-semibold text-[#2C7381]">
							✦ Generated by AI
						</span>
					</div>
					<p className="text-[13px] leading-[1.6] text-[#4A554F]">
						Keep drinks ice-cold for 24 hours or piping hot for 12 with
						double-wall vacuum insulation. Built from 18/8 food-grade stainless
						steel — BPA-free, rust-proof.
					</p>
				</div>

				<div className="rounded-xl border border-[#E9E8E6] p-4">
					<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
						<div className="text-sm font-bold text-[#123A40]">
							Product media
						</div>
						<span className="rounded-full bg-[#EAF1F2] px-2.5 py-1 text-[11px] font-semibold text-[#2C7381]">
							4 AI Images ✦
						</span>
					</div>
					<div className="grid grid-cols-2 gap-2.5">
						{mediaItems.map((item) => (
							<div
								key={item.id}
								className="relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-[#E9E8E6]"
								style={{ backgroundColor: item.bg }}
							>
								<GalleryIcon className="size-8 text-[#B7B4B8]" />
								<span className="absolute bottom-2 left-2 rounded-full bg-[#123A40]/80 px-2 py-0.5 text-[9px] font-bold text-white">
									AI ✦
								</span>
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}

function DistributionPanel({ active }: { active: boolean }) {
	const queued = useCountUp({ target: 12, active, duration: 1000 });
	const published = useCountUp({ target: 8, active, duration: 1000 });
	const mins = useCountUp({ target: 0, active, duration: 1000 });

	const posts = [
		{
			icon: CupIcon,
			name: "Insulated Water Bottle — New Arrival",
			cap: "Cold for 24h, hot for 12. The upgrade your daily carry deserves.",
			plats: ["Facebook", "Instagram"],
			when: "Today · 2:00 PM",
			status: "Scheduled ✓",
			badgeClass: "bg-[#E9F6EF] text-[#1B9E6B]",
		},
		{
			icon: HeadphonesIcon,
			name: "Bluetooth Headphones — Top Seller",
			cap: "40-hour battery, active noise cancelling. One charge a week.",
			plats: ["LinkedIn", "Facebook"],
			when: "Tomorrow · 10 AM",
			status: "Queued",
			badgeClass: "bg-[#FBF0D6] text-[#B67A12]",
		},
		{
			icon: EssetionalFlashIcon,
			name: "Chef's Knife — Pro Pick",
			cap: "Razor-sharp high-carbon edge with full-tang balance.",
			plats: ["Instagram", "Facebook"],
			when: "Thu · 9:00 AM",
			status: "Draft",
			badgeClass: "bg-[#F1F0EC] text-[#6E6A72]",
		},
	];

	return (
		<div className="p-4 sm:p-5">
			<div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
				<div className="flex items-center gap-2.5 rounded-xl border border-[#E9E8E6] bg-[#F7FAFA] px-3.5 py-3">
					<div className="flex size-[34px] flex-none items-center justify-center rounded-[10px] bg-[#EAF1F2] text-[#2C7381]">
						<DocumentTextIcon className="size-4" />
					</div>
					<div>
						<div className="text-xl leading-none font-bold text-[#123A40]">
							{queued}
						</div>
						<div className="mt-0.5 text-[11px] text-[#6E6A72]">queued</div>
					</div>
				</div>
				<div className="flex items-center gap-2.5 rounded-xl border border-[#E9E8E6] bg-[#F7FAFA] px-3.5 py-3">
					<div className="flex size-[34px] flex-none items-center justify-center rounded-[10px] bg-[#E9F6EF] text-[#1B9E6B]">
						<EssetionalSendIcon className="size-4" />
					</div>
					<div>
						<div className="text-xl leading-none font-bold text-[#123A40]">
							{published}
						</div>
						<div className="mt-0.5 text-[11px] text-[#6E6A72]">published</div>
					</div>
				</div>
				<div className="col-span-2 flex items-center gap-2.5 rounded-xl border border-[#E9E8E6] bg-[#F7FAFA] px-3.5 py-3 sm:col-span-1">
					<div className="flex size-[34px] flex-none items-center justify-center rounded-[10px] bg-[#FBF0D6] text-[#B67A12]">
						<TimeClockIcon className="size-4" />
					</div>
					<div>
						<div className="text-xl leading-none font-bold text-[#123A40]">
							{mins}
						</div>
						<div className="mt-0.5 text-[11px] text-[#6E6A72]">mins manual</div>
					</div>
				</div>
			</div>

			<div className="mb-3 text-[11.5px] font-semibold tracking-[0.015em] text-[#587176]">
				POST QUEUE · AI GENERATED
			</div>

			<div className="space-y-2.5">
				{posts.map((p) => {
					const PostIcon = p.icon;
					return (
						<div
							key={p.name}
							className="rounded-xl border border-[#E9E8E6] px-4 py-3.5"
						>
							<div className="flex flex-wrap gap-3.5">
								<div className="flex size-[52px] flex-none items-center justify-center rounded-[10px] bg-[#EAF1F2] text-[#2C7381]">
									<PostIcon className="size-[22px]" />
								</div>
								<div className="min-w-[160px] flex-1">
									<div className="mb-0.5 text-sm font-bold text-[#123A40]">
										{p.name}
									</div>
									<div className="mb-2 text-[13px] leading-[1.45] text-[#6E6A72]">
										{p.cap}
									</div>
									<div className="flex flex-wrap gap-1.5">
										{p.plats.map((plat) => (
											<span
												key={plat}
												className="rounded-full bg-[#F1F0EC] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#6E6A72]"
											>
												{plat}
											</span>
										))}
									</div>
								</div>
								<div className="ml-auto flex-none text-left sm:text-right">
									<div className="mb-2 flex items-center gap-1 text-[11px] whitespace-nowrap text-[#9E9CA0] sm:justify-end">
										<CalendarIcon className="size-3.5" />
										{p.when}
									</div>
									<span
										className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${p.badgeClass}`}
									>
										{p.status}
									</span>
								</div>
							</div>
						</div>
					);
				})}
			</div>

			<div className="mt-4 flex flex-wrap items-start gap-3.5 rounded-[14px] border border-[#D4E7E5] bg-[#EAF3F2] px-[18px] py-4">
				<div className="flex size-[38px] flex-none items-center justify-center rounded-[11px] bg-[#0E6B5E] text-white">
					▲
				</div>
				<div className="min-w-[200px] flex-1">
					<div className="mb-1 text-sm font-semibold text-[#123A40]">
						This week&apos;s reach
					</div>
					<div className="text-[13.5px] leading-[1.65] text-[#42615F]">
						8 posts published · 24,800 impressions · 312 link clicks
					</div>
				</div>
				<span className="flex-none rounded-full bg-[#E9F6EF] px-2.5 py-1 text-[11px] font-semibold text-[#1B9E6B]">
					▲ +18% reach
				</span>
			</div>

			<div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#F0EFEC] pt-3.5">
				{["Post Queue", "Calendar", "Analytics", "Settings"].map((nav, idx) => (
					<div
						key={nav}
						className={`rounded-full px-3.5 py-2 text-xs font-semibold whitespace-nowrap ${
							idx === 0 ? "bg-[#2C7381] text-white" : "text-[#9E9CA0]"
						}`}
					>
						{nav}
					</div>
				))}
			</div>
		</div>
	);
}

function VisibilityPanel({ active }: { active: boolean }) {
	const score = useCountUp({ target: 94, active, duration: 1000 });
	const arcLen = 223;
	const arcOffset = active ? arcLen * (1 - 94 / 100) : arcLen;

	const platforms = [
		{
			letter: "AI",
			bg: "#2C7381",
			name: "ChatGPT",
			note: 'Ranking #1 · "insulated water bottle"',
			badge: "Active",
			badgeClass: "bg-[#E9F6EF] text-[#1B9E6B]",
		},
		{
			letter: "P",
			bg: "#5A4BC4",
			name: "Perplexity AI",
			note: "Cited in 3 recent product searches",
			badge: "Active",
			badgeClass: "bg-[#E9F6EF] text-[#1B9E6B]",
		},
		{
			letter: "G",
			bg: "#B67A12",
			name: "Google AI Overview",
			note: "2 FAQs need updating · improving",
			badge: "Growing",
			badgeClass: "bg-[#FBF0D6] text-[#B67A12]",
		},
	];

	const faqs = [
		{
			q: "Does this bottle really keep drinks cold for 24 hours?",
			a: "Yes — double-wall vacuum insulation holds cold up to 24h and hot up to 12h, even in a hot car.",
			badge: "LLM Ready ✓",
			badgeClass: "bg-[#E9F6EF] text-[#1B9E6B]",
		},
		{
			q: "Is it leak-proof enough for a backpack?",
			a: "Yes — the threaded lid seals tight, so it travels safely in any bag.",
			badge: "LLM Ready ✓",
			badgeClass: "bg-[#E9F6EF] text-[#1B9E6B]",
		},
		{
			q: "Which finishes are available?",
			a: "Click to complete this FAQ and boost your AI visibility score by +3 pts",
			badge: "Draft · Review",
			badgeClass: "bg-[#FBF0D6] text-[#B67A12]",
		},
	];

	return (
		<div className="p-4 sm:p-5">
			<div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1.1fr]">
				<div className="rounded-xl border border-[#E9E8E6] p-4 text-center">
					<div className="mb-3 text-[11.5px] font-semibold tracking-[0.015em] text-[#587176]">
						AI VISIBILITY SCORE
					</div>
					<div className="relative mx-auto h-[104px] w-[170px] max-w-full">
						<svg
							aria-hidden="true"
							width="170"
							height="90"
							viewBox="0 0 170 90"
							className="h-auto max-w-full"
						>
							<path
								d="M14 82 A71 71 0 0 1 156 82"
								fill="none"
								stroke="#EAF0F0"
								strokeWidth="14"
								strokeLinecap="round"
							/>
							<path
								d="M14 82 A71 71 0 0 1 156 82"
								fill="none"
								stroke="#2C7381"
								strokeWidth="14"
								strokeLinecap="round"
								strokeDasharray={arcLen}
								strokeDashoffset={arcOffset}
								style={{
									transition:
										"stroke-dashoffset 1.1s cubic-bezier(.22,1,.36,1)",
								}}
							/>
						</svg>
						<div className="absolute inset-x-0 top-[34px] text-center">
							<span className="text-4xl leading-none font-semibold tracking-[-0.04em] text-[#123A40]">
								{score}
							</span>
						</div>
						<div className="absolute inset-x-0 top-[76px] text-center text-xs text-[#587176]">
							out of 100
						</div>
					</div>
					<div className="mt-1.5 text-[11.5px] font-semibold text-[#1B9E6B]">
						↑ Up from 41 last month
					</div>
				</div>

				<div className="min-w-0">
					<div className="mb-3 text-[11.5px] font-semibold tracking-[0.015em] text-[#587176]">
						PLATFORM RANKING
					</div>
					<div className="space-y-2.5">
						{platforms.map((p) => (
							<div
								key={p.name}
								className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E9E8E6] px-4 py-3"
							>
								<div
									className="flex size-[34px] flex-none items-center justify-center rounded-[9px] text-xs font-bold text-white"
									style={{ backgroundColor: p.bg }}
								>
									{p.letter}
								</div>
								<div className="min-w-[120px] flex-1">
									<div className="text-[13px] font-bold text-[#123A40]">
										{p.name}
									</div>
									<div className="text-xs text-[#6E6A72]">{p.note}</div>
								</div>
								<span
									className={`flex-none rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${p.badgeClass}`}
								>
									{p.badge}
								</span>
							</div>
						))}
					</div>
				</div>
			</div>

			<div className="mb-3 text-[11.5px] font-semibold tracking-[0.015em] text-[#587176]">
				AI-GENERATED FAQS · LLM OPTIMISED
			</div>
			<div className="space-y-2.5">
				{faqs.map((f) => (
					<div
						key={f.q}
						className="rounded-xl border border-[#E9E8E6] px-4 py-3.5"
					>
						<div className="mb-2 flex flex-wrap items-start justify-between gap-3">
							<div className="text-[13.5px] font-bold text-[#123A40]">
								{f.q}
							</div>
							<span
								className={`flex-none rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${f.badgeClass}`}
							>
								{f.badge}
							</span>
						</div>
						<div className="text-[13px] leading-[1.55] text-[#6E6A72]">
							{f.a}
						</div>
					</div>
				))}
			</div>
		</div>
	);
}

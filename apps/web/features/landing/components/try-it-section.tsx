"use client";

import {
	ActivityIcon,
	EssetionalSendIcon,
	GalleryIcon,
	InfoCircleIcon,
	MagicpenIcon,
	TagIcon,
} from "@assistra/icons";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@workspace/ui/components/accordion";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@workspace/ui/components/tabs";
import { motion, useInView } from "motion/react";
import { useRef, useState } from "react";
import { type ProductKey, TRY_IT_PRODUCTS } from "../landing-data";
import { useCountUp, useTypewriter } from "../motion";

type TabKey = "title" | "image" | "faq" | "social" | "visibility";

const PRODUCT_KEYS: ProductKey[] = ["bottle", "headphones", "board", "knife"];

const TAB_ITEMS: Array<{ key: TabKey; label: string }> = [
	{ key: "title", label: "Amazon Title" },
	{ key: "image", label: "AI Image Brief" },
	{ key: "faq", label: "AI FAQ" },
	{ key: "social", label: "Social Post" },
	{ key: "visibility", label: "AI Visibility Score" },
];

export function TryItSection() {
	const [productKey, setProductKey] = useState<ProductKey>("bottle");
	const [tabKey, setTabKey] = useState<TabKey>("title");
	const wrapRef = useRef<HTMLDivElement>(null);
	const inView = useInView(wrapRef, { once: true, amount: 0.15 });

	const product = TRY_IT_PRODUCTS[productKey];

	const typedTitle = useTypewriter(product.title, inView && tabKey === "title");
	const typedHero = useTypewriter(product.hero, inView && tabKey === "image");
	const typedCaption = useTypewriter(
		product.social.caption,
		inView && tabKey === "social",
	);

	const charCount = useCountUp({
		target: product.charCount,
		active: inView && tabKey === "title",
		duration: 900,
	});
	const keywordsCount = useCountUp({
		target: product.keywords,
		active: inView && tabKey === "title",
		duration: 900,
	});
	const a9Score = useCountUp({
		target: product.a9,
		active: inView && tabKey === "title",
		duration: 900,
	});

	const visScore = useCountUp({
		target: product.vis.score,
		active: inView && tabKey === "visibility",
		duration: 900,
	});
	const chatgptScore = useCountUp({
		target: product.vis.chatgpt,
		active: inView && tabKey === "visibility",
		duration: 900,
	});
	const perplexityScore = useCountUp({
		target: product.vis.perplexity,
		active: inView && tabKey === "visibility",
		duration: 900,
	});
	const googleScore = useCountUp({
		target: product.vis.google,
		active: inView && tabKey === "visibility",
		duration: 900,
	});

	const arcLen = 194.8;
	const arcOffset =
		inView && tabKey === "visibility"
			? arcLen * (1 - product.vis.score / 100)
			: arcLen;

	return (
		<section
			id="try-it"
			className="bg-[#f2f7f7] py-16 text-[#173d45] lg:py-[88px]"
		>
			<div className="mx-auto max-w-[1184px] px-5 sm:px-[22px] lg:px-7">
				<div className="mb-10 text-center">
					<div className="mb-3 text-xs font-semibold tracking-[0.02em] text-[#567c82]">
						TRY IT RIGHT NOW
					</div>
					<h2 className="mb-4 text-[clamp(32px,4vw,44px)] leading-[1.12] font-semibold tracking-[-0.035em] text-[#173d45]">
						Your product.
						<br />
						<em className="font-semibold italic">
							Fully optimised in seconds.
						</em>
					</h2>
					<p className="mx-auto max-w-[600px] text-base leading-[1.7] text-[#49646a]">
						Enter any product name and see exactly what Assistra generates —
						Amazon title, AI image brief, FAQ, and social post. No signup
						needed.
					</p>
				</div>

				<div
					ref={wrapRef}
					className="mx-auto max-w-[900px] text-left font-[family-name:var(--font-dm-sans)] tabular-nums"
				>
					{/* Product Selector Chips */}
					<div className="mb-[18px] flex flex-wrap items-center justify-center gap-2.5">
						<span className="text-[13px] font-semibold text-[#49646a]">
							Try:
						</span>
						{PRODUCT_KEYS.map((key) => {
							const item = TRY_IT_PRODUCTS[key];
							const active = productKey === key;
							return (
								<motion.button
									key={key}
									type="button"
									whileTap={{ scale: 0.97 }}
									onClick={() => setProductKey(key)}
									className={`relative cursor-pointer rounded-lg border px-4 py-2 text-[13px] font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68] ${
										active
											? "border-[#2C7381] text-[#2C7381]"
											: "border-transparent bg-[#F1F0EC] text-[#6E6A72] hover:text-[#173d45]"
									}`}
								>
									{active && (
										<motion.span
											layoutId="try-it-chip-bg"
											transition={{
												type: "spring",
												stiffness: 380,
												damping: 30,
											}}
											className="absolute inset-0 rounded-lg bg-[#EAF1F2]"
										/>
									)}
									<span className="relative z-10">{item.label}</span>
								</motion.button>
							);
						})}
					</div>

					{/* Interactive Tabs */}
					<Tabs
						value={tabKey}
						onValueChange={(val) => setTabKey(val as TabKey)}
						className="w-full gap-0"
					>
						<TabsList
							variant="line"
							className="mb-[22px] flex h-auto w-full flex-wrap rounded-none border-b border-[#ECEBEC] bg-transparent p-0 sm:flex-nowrap"
						>
							{TAB_ITEMS.map((tab) => {
								const isActive = tabKey === tab.key;
								return (
									<TabsTrigger
										key={tab.key}
										value={tab.key}
										className="relative min-w-0 flex-1 basis-1/3 cursor-pointer rounded-none border-b-2 border-transparent px-2 py-3 text-center text-xs font-semibold whitespace-nowrap text-[#52666a] after:hidden hover:text-[#173d45] data-active:text-[#205e6a] sm:basis-0 sm:text-[13px]"
									>
										{tab.label}
										{isActive && (
											<motion.span
												layoutId="try-it-tab-indicator"
												transition={{
													type: "spring",
													stiffness: 400,
													damping: 32,
												}}
												className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-[#2C7381]"
											/>
										)}
									</TabsTrigger>
								);
							})}
						</TabsList>

						{/* Tab 1: Amazon Title */}
						<TabsContent value="title">
							<div className="overflow-hidden rounded-2xl border border-[#E9E8E6] bg-white shadow-[0_12px_34px_-20px_rgba(20,52,58,0.28)]">
								<CardHeader
									icon={<TagIcon className="size-[18px]" />}
									bg="#2C7381"
									title="Amazon Listing Optimizer"
									subtitle="Keyword-rich, A9-algorithm ready, character-count compliant"
								/>
								<div className="px-6 py-[22px]">
									<div className="mb-2.5 text-[11px] font-bold tracking-[0.08em] text-[#9E9CA0]">
										OPTIMIZED AMAZON TITLE
									</div>
									<div className="mb-5 rounded-[10px] border-l-[3px] border-[#2C7381] bg-[#F5F9F9] px-[18px] py-4">
										<div className="min-h-[52px] text-[17px] leading-[1.5] font-semibold tracking-[-0.01em] text-[#123A40]">
											{typedTitle}
										</div>
									</div>

									<div className="mb-[22px] grid grid-cols-2 gap-3 sm:grid-cols-3">
										<StatBox
											label="CHARACTER COUNT"
											value={charCount}
											sub="/ 200 max"
										/>
										<StatBox
											label="KEYWORDS USED"
											value={keywordsCount}
											sub="high-volume terms"
										/>
										<StatBox
											label="A9 SCORE"
											value={a9Score}
											sub="/ 100"
											green
										/>
									</div>

									<div className="mb-3 text-[11px] font-bold tracking-[0.08em] text-[#9E9CA0]">
										AI-GENERATED BULLET POINTS
									</div>
									<div className="space-y-2">
										{product.bullets.map((bullet) => (
											<div
												key={bullet}
												className="flex items-start gap-3 rounded-[10px] bg-[#FAFAF9] px-3.5 py-3"
											>
												<MagicpenIcon className="mt-0.5 size-4 shrink-0 text-[#2C7381]" />
												<span className="text-sm leading-[1.65] text-[#3D3940]">
													{bullet}
												</span>
											</div>
										))}
									</div>
								</div>
							</div>
						</TabsContent>

						{/* Tab 2: AI Image Brief */}
						<TabsContent value="image">
							<div className="overflow-hidden rounded-2xl border border-[#E9E8E6] bg-white shadow-[0_12px_34px_-20px_rgba(20,52,58,0.28)]">
								<CardHeader
									icon={<GalleryIcon className="size-[18px]" />}
									bg="#123A40"
									title="AI Image Generator"
									subtitle="Amazon-compliant brief · Studio-quality · White background ready"
								/>
								<div className="px-6 py-[22px]">
									<div className="grid grid-cols-1 gap-[22px] sm:grid-cols-2">
										<div>
											<div className="mb-2 text-[11.5px] font-semibold tracking-[0.015em] text-[#2C7381]">
												HERO IMAGE PROMPT
											</div>
											<div className="min-h-[120px] rounded-[10px] border-l-[3px] border-[#2C7381] bg-[#F5F9F9] p-4 text-sm leading-[1.65] text-[#3D3940]">
												{typedHero}
											</div>
										</div>
										<div>
											<div className="mb-2 text-[11.5px] font-semibold tracking-[0.015em] text-[#2C7381]">
												LIFESTYLE IMAGE PROMPT
											</div>
											<div className="min-h-[120px] rounded-[10px] border-l-[3px] border-[#2C7381] bg-[#F5F9F9] p-4 text-sm leading-[1.65] text-[#3D3940]">
												{product.lifestyle}
											</div>
										</div>
									</div>

									<div className="mt-5 rounded-xl border border-[#F1E4BE] bg-[#FBF6E8] px-[18px] py-4">
										<div className="mb-2 text-[11.5px] font-semibold tracking-[0.015em] text-[#B67A12]">
											AMAZON COMPLIANCE NOTES
										</div>
										<div className="text-sm leading-[1.65] text-[#7A6A50]">
											{product.compliance}
										</div>
									</div>
								</div>
							</div>
						</TabsContent>

						{/* Tab 3: AI FAQ */}
						<TabsContent value="faq">
							<div className="overflow-hidden rounded-2xl border border-[#E9E8E6] bg-white shadow-[0_12px_34px_-20px_rgba(20,52,58,0.28)]">
								<CardHeader
									icon={<InfoCircleIcon className="size-[18px]" />}
									bg="#2C7381"
									title="AI FAQ Generator"
									subtitle="ChatGPT & Perplexity optimised · Schema markup ready · Converts browsers to buyers"
								/>
								<div className="px-6 py-[22px]">
									<Accordion
										key={productKey}
										defaultValue={["faq-0"]}
										className="space-y-2.5 rounded-none border-0"
									>
										{product.faq.map((item, idx) => (
											<AccordionItem
												key={item.q}
												value={`faq-${idx}`}
												className="overflow-hidden rounded-xl border border-[#E9E8E6] bg-white not-last:border-b data-open:bg-white"
											>
												<AccordionTrigger className="px-[18px] py-[15px] text-[14.5px] leading-[1.5] font-semibold text-[#123A40] hover:no-underline">
													{item.q}
												</AccordionTrigger>
												<AccordionContent className="px-[18px] text-sm leading-[1.65] text-[#6E6A72]">
													{item.a}
												</AccordionContent>
											</AccordionItem>
										))}
									</Accordion>

									<div className="mt-2.5 flex items-start gap-2.5 rounded-xl border border-[#DCEBEB] bg-[#EEF6F6] px-4 py-3.5">
										<InfoCircleIcon className="mt-0.5 size-[18px] shrink-0 text-[#2C7381]" />
										<span className="text-sm leading-[1.65] text-[#3D6A70]">
											These FAQs are structured for ChatGPT and Perplexity to
											cite your product. AI Visibility Score impact:{" "}
											<strong className="font-semibold text-[#123A40]">
												+18–24 points
											</strong>{" "}
											estimated.
										</span>
									</div>
								</div>
							</div>
						</TabsContent>

						{/* Tab 4: Social Post */}
						<TabsContent value="social">
							<div className="overflow-hidden rounded-2xl border border-[#E9E8E6] bg-white shadow-[0_12px_34px_-20px_rgba(20,52,58,0.28)]">
								<CardHeader
									icon={<EssetionalSendIcon className="size-[18px]" />}
									bg="#C9822B"
									title="Social Post Generator"
									subtitle="Platform-native tone · Hashtag optimised · Ready to publish"
								/>
								<div className="px-6 py-[22px]">
									<div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-[220px_1fr]">
										{/* Phone Mockup */}
										<div className="mx-auto w-[220px] rounded-[22px] border border-[#E9E8E6] bg-white p-2 shadow-[0_14px_34px_-18px_rgba(20,52,58,0.32)] sm:mx-0">
											<div className="flex h-[206px] items-center justify-center rounded-t-2xl bg-gradient-to-br from-[#7C5CF6] via-[#EC4899] to-[#F59E0B]">
												<GalleryIcon className="size-10 text-white/75" />
											</div>
											<div className="rounded-b-[14px] border border-t-0 border-[#F0EFEC] bg-white px-3 py-[11px]">
												<div className="mb-[7px] flex items-center gap-[7px]">
													<div className="size-[22px] rounded-full bg-[#2C7381]" />
													<span className="text-xs font-semibold text-[#123A40]">
														yourbrand
													</span>
												</div>
												<div className="text-[11px] leading-[1.5] text-[#6E6A72]">
													{product.social.caption
														.replace(/\n+/g, " ")
														.slice(0, 88)}
													…
												</div>
											</div>
										</div>

										<div>
											<div className="mb-2 text-[11.5px] font-semibold tracking-[0.015em] text-[#9E9CA0]">
												CAPTION
											</div>
											<div className="mb-4 min-h-[150px] rounded-xl bg-[#FAFAF9] px-[18px] py-4">
												<div className="text-sm leading-[1.7] whitespace-pre-line text-[#2A2620]">
													{typedCaption}
												</div>
											</div>
											<div className="mb-3.5 flex flex-wrap gap-2">
												{product.social.hashtags.map((tag) => (
													<span
														key={tag}
														className="rounded-full bg-[#EAF1F2] px-3 py-[5px] text-xs font-semibold text-[#2C7381]"
													>
														{tag}
													</span>
												))}
											</div>
											<div className="text-[12.5px] text-[#9E9CA0]">
												Best time to post:{" "}
												<strong className="font-semibold text-[#2C7381]">
													{product.social.bestTime}
												</strong>
											</div>
										</div>
									</div>
								</div>
							</div>
						</TabsContent>

						{/* Tab 5: AI Visibility Score */}
						<TabsContent value="visibility">
							<div className="overflow-hidden rounded-2xl border border-[#E9E8E6] bg-white shadow-[0_12px_34px_-20px_rgba(20,52,58,0.28)]">
								<CardHeader
									icon={<ActivityIcon className="size-[18px]" />}
									bg="#2C7381"
									title="AI Visibility Score"
									subtitle="ChatGPT · Perplexity · Google AI · Ranking readiness"
								/>
								<div className="px-6 py-[22px]">
									<div className="mb-1.5 flex flex-col items-stretch gap-6 sm:flex-row sm:items-center">
										<div className="relative mx-auto h-[120px] w-[150px] flex-none sm:mx-0">
											<svg
												aria-hidden="true"
												width="150"
												height="96"
												viewBox="0 0 150 96"
											>
												<path
													d="M13 86 A62 62 0 0 1 137 86"
													fill="none"
													stroke="#EAF0F0"
													strokeWidth="14"
													strokeLinecap="round"
												/>
												<path
													d="M13 86 A62 62 0 0 1 137 86"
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
											<div className="absolute inset-x-0 top-11 text-center">
												<span className="text-[30px] font-bold text-[#123A40]">
													{visScore}
												</span>
												<span className="text-xs text-[#9E9CA0]"> /100</span>
											</div>
											<div className="absolute inset-x-0 top-[94px] text-center">
												<span className="inline-block rounded-full bg-[#FBF0D6] px-3.5 py-1 text-[11.5px] font-bold text-[#B67A12]">
													{product.vis.label}
												</span>
											</div>
										</div>

										<div className="min-w-[260px] flex-1">
											<p className="mb-[18px] text-[13.5px] leading-[1.6] text-[#6E6A72]">
												{product.vis.desc}
											</p>
											<VisBar
												name="ChatGPT"
												value={product.vis.chatgpt}
												displayValue={chatgptScore}
												active={inView && tabKey === "visibility"}
											/>
											<VisBar
												name="Perplexity"
												value={product.vis.perplexity}
												displayValue={perplexityScore}
												active={inView && tabKey === "visibility"}
											/>
											<VisBar
												name="Google AI"
												value={product.vis.google}
												displayValue={googleScore}
												active={inView && tabKey === "visibility"}
											/>
										</div>
									</div>

									<div className="mt-[18px] rounded-xl border border-[#DCEBEB] bg-[#EEF6F6] px-[18px] py-4">
										<div className="mb-2.5 text-[11.5px] font-semibold tracking-[0.015em] text-[#2C7381]">
											QUICK WINS TO BOOST SCORE
										</div>
										<div className="space-y-1 text-sm leading-[1.65] text-[#3D6A70]">
											{product.vis.wins.map((win) => (
												<div key={win}>→ {win}</div>
											))}
										</div>
									</div>
								</div>
							</div>
						</TabsContent>
					</Tabs>
				</div>
			</div>
		</section>
	);
}

function CardHeader({
	icon,
	bg,
	title,
	subtitle,
}: {
	icon: React.ReactNode;
	bg: string;
	title: string;
	subtitle: string;
}) {
	return (
		<div className="flex items-center gap-3 border-b border-[#ECEBEC] bg-[#FAFAF9] px-5 py-[15px]">
			<div
				className="flex size-[38px] flex-none items-center justify-center rounded-[10px] text-white"
				style={{ backgroundColor: bg }}
			>
				{icon}
			</div>
			<div>
				<div className="text-base leading-[1.3] font-semibold tracking-[-0.015em] text-[#123A40]">
					{title}
				</div>
				<div className="mt-0.5 text-[12.5px] leading-[1.45] text-[#5c7276]">
					{subtitle}
				</div>
			</div>
		</div>
	);
}

function StatBox({
	label,
	value,
	sub,
	green = false,
}: {
	label: string;
	value: string;
	sub: string;
	green?: boolean;
}) {
	return (
		<div
			className={`rounded-xl border px-4 py-3.5 ${
				green
					? "border-[#D6EAD6] bg-[#F1F8F1]"
					: "border-[#E1EDEE] bg-[#F3F8F8]"
			}`}
		>
			<div
				className={`mb-1.5 text-[11.5px] font-semibold tracking-[0.015em] ${
					green ? "text-[#1B9E6B]" : "text-[#2C7381]"
				}`}
			>
				{label}
			</div>
			<div
				className={`text-[28px] leading-none font-semibold tracking-[-0.03em] ${
					green ? "text-[#1B9E6B]" : "text-[#123A40]"
				}`}
			>
				{value}
			</div>
			<div className="mt-1 text-xs text-[#5b7276]">{sub}</div>
		</div>
	);
}

function VisBar({
	name,
	value,
	displayValue,
	active,
}: {
	name: string;
	value: number;
	displayValue: string;
	active: boolean;
}) {
	return (
		<div className="mb-3 flex items-center gap-3.5">
			<span className="w-20 text-[13px] font-medium text-[#40585d]">
				{name}
			</span>
			<div className="h-[9px] flex-1 overflow-hidden rounded-md bg-[#EEEDEA]">
				<div
					className="h-full rounded-md bg-[#2C7381] transition-all duration-1000 ease-out"
					style={{ width: active ? `${value}%` : "0%" }}
				/>
			</div>
			<span className="w-7 text-right text-sm font-semibold text-[#123A40]">
				{displayValue}
			</span>
		</div>
	);
}

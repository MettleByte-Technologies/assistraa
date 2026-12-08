export type ProductKey = "bottle" | "headphones" | "board" | "knife";

export interface ProductDemoData {
	key: ProductKey;
	label: string;
	title: string;
	charCount: number;
	keywords: number;
	a9: number;
	bullets: string[];
	hero: string;
	lifestyle: string;
	compliance: string;
	faq: Array<{ q: string; a: string }>;
	social: {
		caption: string;
		hashtags: string[];
		bestTime: string;
	};
	vis: {
		score: number;
		label: string;
		chatgpt: number;
		perplexity: number;
		google: number;
		desc: string;
		wins: string[];
	};
}

const COMPLIANCE_NOTE =
	"White background required for hero image (min 85% pure white). No text, logos, or graphics. Product must fill at least 85% of frame. No mannequins for hard goods. RGB color space, min 1000px on shortest side.";

const VISIBILITY_WINS = [
	"Add 5+ structured FAQs with schema markup — estimated +18 score points",
	"Include detailed product specifications in listing description — +8 points",
	"Add LLM-optimized category and use-case keywords — +6 points",
];

const makeTags = (extra: string[]) => [
	"#ecommerce",
	"#amazon",
	...extra,
	"#musthave",
	"#shopping",
	"#deals",
	"#review",
	"#unboxing",
	"#smallbusiness",
];

export const TRY_IT_PRODUCTS: Record<ProductKey, ProductDemoData> = {
	bottle: {
		key: "bottle",
		label: "Insulated Water Bottle",
		title:
			"Stainless Steel Insulated Water Bottle 32oz — Premium Quality | Professional Grade | Leak-Proof | Keeps Cold 24H | Perfect Gift — Satisfaction Guaranteed",
		charCount: 159,
		keywords: 5,
		a9: 82,
		bullets: [
			"PREMIUM QUALITY: Double-wall vacuum insulation keeps drinks cold 24h, hot 12h",
			"PROFESSIONAL GRADE: 18/8 food-grade stainless steel, BPA-free and rust-proof",
			"LEAK-PROOF DESIGN: Threaded lid seals tight — toss it in any bag with confidence",
			"FITS YOUR LIFE: Slim 32oz body slides into car cup holders and backpack pockets",
			"PERFECT GIFT: Sweat-free exterior and 5 finishes — satisfaction guaranteed",
		],
		hero: "Studio product photography: Stainless Steel Insulated Water Bottle 32oz centered on pure white (#FFFFFF) background. Shot from 3/4 angle at eye level, soft diffused lighting from top-left, subtle shadow beneath product.",
		lifestyle:
			"Lifestyle photo: Stainless Steel Insulated Water Bottle 32oz used by a confident professional in a bright modern home. Natural window light, warm aspirational mood.",
		compliance: COMPLIANCE_NOTE,
		faq: [
			{
				q: "What makes this bottle better than competitors?",
				a: "Double-wall vacuum insulation holds temperature far longer than single-wall bottles. The 18/8 food-grade steel is BPA-free, rust-proof, and won’t retain flavors.",
			},
			{
				q: "Is it easy to use?",
				a: "Fill it, twist the leak-proof lid, and go. The wide mouth fits standard ice cubes and hand-washes easily.",
			},
			{
				q: "How long does it keep drinks cold or hot?",
				a: "Cold for up to 24 hours and hot for up to 12, even in direct sun or a hot car.",
			},
			{
				q: "Will it fit in a cup holder and my bag?",
				a: "Yes. The 32oz body fits most car cup holders and backpack pockets, with a sweat-free exterior.",
			},
			{
				q: "What is covered if something goes wrong?",
				a: "Every bottle ships with a satisfaction guarantee — no questions asked.",
			},
		],
		social: {
			caption:
				"✨ Introducing the bottle that’s changing the game! 🙌\n\nTired of settling for less?\n\n→ Premium quality that lasts\n→ Effortless to use\n→ Loved by thousands\n\nTap the link in bio to grab yours. 👆",
			hashtags: makeTags(["#shopify", "#product", "#quality", "#lifestyle"]),
			bestTime: "Tuesday–Thursday, 6–9 PM local time",
		},
		vis: {
			score: 42,
			label: "Needs Work",
			chatgpt: 38,
			perplexity: 45,
			google: 44,
			desc: "Limited AI search visibility. Without structured FAQs and schema markup, ChatGPT and Perplexity cannot easily cite this product.",
			wins: VISIBILITY_WINS,
		},
	},
	headphones: {
		key: "headphones",
		label: "Bluetooth Headphones",
		title:
			"Wireless Bluetooth Headphones Over-Ear — Active Noise Cancelling | 40H Battery | Hi-Fi Sound | Memory-Foam Comfort | Built-In Mic — Travel Ready",
		charCount: 147,
		keywords: 6,
		a9: 79,
		bullets: [
			"ACTIVE NOISE CANCELLING: Hybrid ANC silences engines, offices, and crowds",
			"40-HOUR BATTERY: A single charge covers a week of commutes; USB-C fast-charge",
			"HI-FI SOUND: 40mm drivers tuned for deep bass and crisp, balanced highs",
			"ALL-DAY COMFORT: Memory-foam ear cushions and a lightweight adjustable band",
			"CRYSTAL-CLEAR CALLS: Dual beam-forming mics cut background noise on every call",
		],
		hero: "Studio product photography: Wireless Bluetooth Headphones centered on pure white background. Ear cups angled to show cushioning, soft diffused lighting.",
		lifestyle:
			"Lifestyle photo: headphones worn by a focused commuter on a bright train platform, softly blurred city motion behind.",
		compliance: COMPLIANCE_NOTE,
		faq: [
			{
				q: "What makes these headphones better than competitors?",
				a: "Hybrid ANC paired with 40mm hi-fi drivers gives library-quiet focus and studio-grade sound at 40 hours per charge.",
			},
			{
				q: "How long does the battery last?",
				a: "Up to 40 hours with ANC off, around 30 with it on. A 10-minute charge adds roughly 5 hours.",
			},
			{
				q: "Are they comfortable for long sessions?",
				a: "Memory-foam cushions and a lightweight adjustable band stay comfortable through full workdays.",
			},
			{
				q: "Can I take calls with them?",
				a: "Dual beam-forming microphones isolate your voice and suppress background noise.",
			},
			{
				q: "Do they work with my phone and laptop?",
				a: "Bluetooth 5.3 pairs with any iOS, Android, Windows, or Mac device, with multipoint support.",
			},
		],
		social: {
			caption:
				"✨ Meet the headphones your commute has been missing! 🎧\n\n→ Active noise cancelling that works\n→ 40-hour battery\n→ Hi-fi sound\n\nTap the link in bio. 👆",
			hashtags: makeTags(["#headphones", "#audio", "#anc", "#tech"]),
			bestTime: "Tuesday–Thursday, 6–9 PM local time",
		},
		vis: {
			score: 47,
			label: "Needs Work",
			chatgpt: 44,
			perplexity: 49,
			google: 48,
			desc: "Some AI search presence but leaves ranking on the table. Structured FAQs would help ChatGPT and Perplexity surface it in comparisons.",
			wins: VISIBILITY_WINS,
		},
	},
	board: {
		key: "board",
		label: "Bamboo Cutting Board",
		title:
			"Organic Bamboo Cutting Board Set 3-Piece — Extra Large | Juice Groove | Knife-Friendly | Reversible | Eco-Friendly Kitchen Gift — Naturally Antimicrobial",
		charCount: 153,
		keywords: 5,
		a9: 80,
		bullets: [
			"ORGANIC BAMBOO: Sustainably grown, naturally antimicrobial, and gentle on knives",
			"3-PIECE SET: Large, medium, and small boards for prep, carving, and serving",
			"JUICE GROOVE: Deep channel catches liquids so your counter stays clean",
			"REVERSIBLE DESIGN: Flat side for slicing, grooved side for roasts and fruit",
			"ECO-FRIENDLY GIFT: Plastic-free, beautifully finished, and giftable out of the box",
		],
		hero: "Studio product photography: Bamboo Cutting Board Set fanned to show all three sizes, on pure white background, soft diffused lighting.",
		lifestyle:
			"Lifestyle photo: board used by a home cook slicing vegetables in a bright modern kitchen, colorful produce as props.",
		compliance: COMPLIANCE_NOTE,
		faq: [
			{
				q: "What makes this set better than competitors?",
				a: "Bamboo resists knife scarring and bacteria better than plastic or soft-wood boards, and the juice groove adds versatility.",
			},
			{
				q: "Is it easy to care for?",
				a: "Hand-wash, dry, and oil occasionally with food-grade mineral oil to keep it sealed and new-looking.",
			},
			{
				q: "Will it dull my knives?",
				a: "No — bamboo protects the board while preserving your blade’s edge, unlike glass or stone.",
			},
			{
				q: "Is it really eco-friendly?",
				a: "Bamboo is a fast-renewing grass, and the set is entirely plastic-free.",
			},
			{
				q: "Is it a good gift?",
				a: "A popular housewarming and wedding gift, practical and giftable straight out of the box.",
			},
		],
		social: {
			caption:
				"✨ Meet the board your kitchen deserves! 🔪\n\n→ Naturally antimicrobial bamboo\n→ 3 sizes with a juice groove\n→ Loved by home cooks\n\nTap the link in bio. 👆",
			hashtags: makeTags([
				"#kitchen",
				"#cooking",
				"#ecofriendly",
				"#homegoods",
			]),
			bestTime: "Tuesday–Thursday, 6–9 PM local time",
		},
		vis: {
			score: 51,
			label: "Needs Work",
			chatgpt: 47,
			perplexity: 54,
			google: 52,
			desc: "Close to strong AI visibility. Structured FAQs and material specs would help ChatGPT and Perplexity recommend it confidently.",
			wins: VISIBILITY_WINS,
		},
	},
	knife: {
		key: "knife",
		label: "Chef's Knife",
		title:
			"Professional Chef’s Knife 8-Inch — High-Carbon Stainless Steel | Razor-Sharp | Full Tang | Ergonomic Handle | Gift Box Included — Lifetime Warranty",
		charCount: 150,
		keywords: 6,
		a9: 84,
		bullets: [
			"RAZOR-SHARP EDGE: Hand-honed 15° high-carbon blade slices clean on the first pass",
			"FULL-TANG BALANCE: Steel runs end-to-end for control-forward, fatigue-free cutting",
			"PRO-GRADE STEEL: Stain- and corrosion-resistant, holds its edge through heavy use",
			"ERGONOMIC HANDLE: Contoured grip stays secure wet or dry, for any hand size",
			"GIFT-READY: Arrives in a magnetic box with a lifetime warranty — chef-approved",
		],
		hero: "Studio product photography: Chef’s Knife on pure white background, lighting raking across the blade to reveal the edge.",
		lifestyle:
			"Lifestyle photo: knife slicing fresh herbs on a wooden board in a bright modern kitchen.",
		compliance: COMPLIANCE_NOTE,
		faq: [
			{
				q: "What makes this knife better than competitors?",
				a: "A hand-honed 15-degree high-carbon edge slices cleaner and holds sharpness longer than mass-produced knives.",
			},
			{
				q: "Is it easy to use and handle?",
				a: "The contoured ergonomic handle keeps a secure grip even when wet, comfortable for long prep sessions.",
			},
			{
				q: "How do I keep it sharp?",
				a: "Hone before use and sharpen with a whetstone every few months. Hand-wash and dry immediately.",
			},
			{
				q: "Is the steel durable?",
				a: "High-carbon stainless resists stains and corrosion while holding a keen edge through daily use.",
			},
			{
				q: "Does it make a good gift?",
				a: "Arrives in a magnetic gift box with a lifetime warranty — a standout present for home cooks.",
			},
		],
		social: {
			caption:
				"✨ Meet the knife that makes prep effortless! 🔪\n\n→ Razor-sharp high-carbon edge\n→ Full-tang balance\n→ Loved by home chefs\n\nTap the link in bio. 👆",
			hashtags: makeTags(["#kitchen", "#cooking", "#chefknife", "#culinary"]),
			bestTime: "Tuesday–Thursday, 6–9 PM local time",
		},
		vis: {
			score: 55,
			label: "Getting There",
			chatgpt: 52,
			perplexity: 57,
			google: 56,
			desc: "Close to strong AI visibility. A few structured FAQs and richer specs would tip ChatGPT and Perplexity toward citing it.",
			wins: VISIBILITY_WINS,
		},
	},
};

export type PillarKey =
	| "strategy"
	| "execution"
	| "distribution"
	| "visibility";

export const PLATFORM_PILLARS: Array<{
	key: PillarKey;
	title: string;
	description: string;
}> = [
	{
		key: "strategy",
		title: "Strategy",
		description:
			"Turn 312 reviews into your next product decision. AI surfaces what customers love, flag, and want — so your next move is obvious.",
	},
	{
		key: "execution",
		title: "Execution",
		description:
			"AI rewrites every listing to convert, then runs the operations behind it — inventory, purchase orders, and SKU-level P&L, all in one place.",
	},
	{
		key: "distribution",
		title: "Distribution",
		description:
			"Every product you publish auto-generates social posts across Facebook, Instagram, and LinkedIn — scheduled for you. $28K/yr in content cost, gone.",
	},
	{
		key: "visibility",
		title: "AI Visibility",
		description:
			"60% of buyers now start on AI search. Stores at Score 90+ capture 3× more of that traffic — at zero ad cost. Your competitors aren't there yet.",
	},
];

export const HOW_IT_WORKS_STEPS = [
	{
		number: 1,
		title: "Connect",
		description: "Shopify, Amazon, Walmart in one click.",
	},
	{
		number: 2,
		title: "Audit",
		description: "Every listing & review scored instantly.",
	},
	{
		number: 3,
		title: "Optimise",
		description: "SEO copy & social posts, on brand.",
	},
	{
		number: 4,
		title: "Watch",
		description: "P&L and rank update live.",
	},
];

export const RESULT_STATS = [
	{ value: "+31%", label: "avg search visibility", highlight: true },
	{ value: "4.2x", label: "faster catalog updates", highlight: false },
	{ value: "$8,200", label: "/mo revenue recovered", highlight: true },
	{ value: "2,347+", label: "stores on autopilot", highlight: false },
];

export const TESTIMONIALS = [
	{
		initials: "SK",
		name: "Sarah K.",
		role: "5K · Fashion store · Shopify Plus",
		beforeBold: "My conversion rate jumped ",
		bold: "34% in the first month",
		afterBold:
			" — better titles, better images, better SEO. Oh, and I got 14 hours a week back too. It's not even close.",
	},
	{
		initials: "MK",
		name: "Marcus K.",
		role: "8K · Gadgets & home · 8-figure DTC brand",
		beforeBold: "Our products now show up in ChatGPT ",
		bold: "and Perplexity. That's a new traffic channel competitors don't even know exists yet.",
		afterBold: " The AI visibility feature alone paid for the year.",
	},
	{
		initials: "JL",
		name: "Jamie L.",
		role: "3K · Health & wellness · Fulfillment by Amazon",
		beforeBold:
			"The margin analysis showed two top sellers were losing money. Fixed pricing added ",
		bold: "$1K/mo in profit.",
		afterBold:
			" Social automation added another 18% in reach without a single hour of effort.",
	},
];

export const FOOTER_COLUMNS = [
	{
		heading: "Product",
		links: [
			{ label: "Listings", href: "#try-it" },
			{ label: "Social posts", href: "#platform" },
			{ label: "P&L", href: "#platform" },
			{ label: "Reviews", href: "#insights" },
		],
	},
	{
		heading: "Company",
		links: [
			{ label: "About", href: "#" },
			{ label: "Careers", href: "#" },
			{ label: "Blog", href: "#" },
			{ label: "Press", href: "#" },
		],
	},
	{
		heading: "Resources",
		links: [
			{ label: "Docs", href: "#" },
			{ label: "Changelog", href: "#" },
			{ label: "Templates", href: "#" },
			{ label: "Status", href: "#" },
		],
	},
	{
		heading: "Legal",
		links: [
			{ label: "Terms", href: "#" },
			{ label: "Privacy", href: "#" },
			{ label: "Security", href: "#" },
			{ label: "DPA", href: "#" },
		],
	},
];

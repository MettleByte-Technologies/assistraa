import {
	IconArrowRight,
	IconCheck,
	IconDownload,
	IconLink,
	IconLoader2,
	IconPlus,
	IconSettings,
	IconTrash,
} from "@tabler/icons-react";
import { Button } from "@workspace/ui/components/button";
import Link from "next/link";
import { DataTableShowcase } from "@/components/design-system/data-table-showcase";
import {
	previewState,
	StateMatrix,
} from "@/components/design-system/state-matrix";
import { ThemeToggle } from "@/components/design-system/theme-toggle";

const colorRoles = [
	{
		name: "Background / Foreground",
		bgClass: "bg-background border border-border",
		fgClass: "text-foreground",
		tokens: "--background / --foreground",
	},
	{
		name: "Card / Card Foreground",
		bgClass: "bg-card border border-border",
		fgClass: "text-card-foreground",
		tokens: "--card / --card-foreground",
	},
	{
		name: "Primary / Primary Foreground",
		bgClass: "bg-primary",
		fgClass: "text-primary-foreground",
		tokens: "--primary / --primary-foreground",
	},
	{
		name: "Secondary / Secondary Foreground",
		bgClass: "bg-secondary",
		fgClass: "text-secondary-foreground",
		tokens: "--secondary / --secondary-foreground",
	},
	{
		name: "Tertiary / Tertiary Foreground",
		bgClass: "bg-tertiary",
		fgClass: "text-tertiary-foreground",
		tokens: "--tertiary / --tertiary-foreground",
	},
	{
		name: "Muted / Muted Foreground",
		bgClass: "bg-muted",
		fgClass: "text-muted-foreground",
		tokens: "--muted / --muted-foreground",
	},
	{
		name: "Accent / Accent Foreground",
		bgClass: "bg-accent",
		fgClass: "text-accent-foreground",
		tokens: "--accent / --accent-foreground",
	},
	{
		name: "Destructive / Destructive Foreground",
		bgClass: "bg-destructive",
		fgClass: "text-destructive-foreground",
		tokens: "--destructive / --destructive-foreground",
	},
	{
		name: "Warning / Warning Foreground",
		bgClass: "bg-warning",
		fgClass: "text-warning-foreground",
		tokens: "--warning / --warning-foreground",
	},
	{
		name: "Success / Success Foreground",
		bgClass: "bg-success",
		fgClass: "text-success-foreground",
		tokens: "--success / --success-foreground",
	},
] as const;

const buttonHierarchies = [
	{
		variant: "default",
		label: "Primary",
		description: "Main call to action across pages and dialogs.",
	},
	{
		variant: "secondary",
		label: "Secondary",
		description: "Teal-bordered secondary action with subtle hover fill.",
	},
	{
		variant: "tertiary",
		label: "Tertiary",
		description: "Borderless text action with light neutral pill on hover.",
	},
] as const;

const utilityVariants = [
	{
		variant: "outline",
		label: "Outline",
		description: "Neutral bordered action for general UI.",
	},
	{
		variant: "ghost",
		label: "Ghost",
		description: "Minimal toolbar action without border.",
	},
	{
		variant: "destructive",
		label: "Destructive",
		description: "Irreversible delete or revoke actions.",
	},
	{
		variant: "link",
		label: "Link",
		description: "Inline text navigation styled as a hyperlink.",
	},
] as const;

const buttonSizes = [
	{ size: "xs", label: "XS", height: "30px" },
	{ size: "sm", label: "Small", height: "36px" },
	{ size: "md", label: "Medium (default)", height: "40px" },
	{ size: "lg", label: "Large", height: "44px" },
	{ size: "xl", label: "XL", height: "48px" },
	{ size: "2xl", label: "2XL", height: "56px" },
] as const;

const typographyScale = [
	{
		token: "type-display",
		spec: "36–44px / 1.1 · Semibold · -0.03em",
		sample: "Your next $200K is already in your catalog.",
	},
	{
		token: "type-h1",
		spec: "28px / 1.2 · Semibold · -0.025em",
		sample: "Create your Assistra account",
	},
	{
		token: "type-h2",
		spec: "22px / 1.25 · Semibold · -0.02em",
		sample: "Verify your email address",
	},
	{
		token: "type-h3",
		spec: "17px / 1.35 · Semibold · -0.015em",
		sample: "Workspace permissions & security",
	},
	{
		token: "type-body",
		spec: "15px / 1.6 · Regular",
		sample: "Enter your work email and password to get started in seconds.",
	},
	{
		token: "type-body-sm",
		spec: "14px / 1.55 · Regular",
		sample: "We sent a 6-digit verification code to your inbox.",
	},
	{
		token: "type-label",
		spec: "13px / 1.4 · Medium",
		sample: "Work email address",
	},
	{
		token: "type-caption",
		spec: "12px / 1.4 · Regular · Muted",
		sample: "Must be at least 8 characters.",
	},
] as const;

const matrixVariants = ["default", "secondary", "tertiary"] as const;
const figmaStates = ["default", "hover", "focus", "disabled"] as const;

export default function DesignSystemPage() {
	return (
		<div className="min-h-svh bg-background text-foreground">
			<header className="border-b border-border bg-card">
				<div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5">
					<div className="flex flex-col gap-1">
						<div className="flex items-center gap-2.5">
							<h1 className="text-xl font-semibold tracking-tight">
								Design System 2.0
							</h1>
							<span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-xs font-medium text-accent-foreground">
								Figma Sync
							</span>
						</div>
						<p className="text-sm text-muted-foreground">
							Foundations and production Button variants synced from Figma
							(press <kbd className="font-mono text-xs">d</kbd> or use the
							toggle to switch themes).
						</p>
					</div>
					<div className="flex items-center gap-3">
						<Link
							href="/"
							className="text-sm font-medium text-muted-foreground hover:text-foreground"
						>
							Home
						</Link>
						<ThemeToggle />
					</div>
				</div>
			</header>

			<main className="mx-auto flex max-w-6xl flex-col gap-14 px-6 py-10">
				{/* Color Roles */}
				<section className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="text-lg font-semibold">Color Roles</h2>
						<p className="text-sm text-muted-foreground">
							Semantic surface and foreground pairs mapped from the Figma color
							system for both light and dark modes.
						</p>
					</div>
					<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
						{colorRoles.map((role) => (
							<div
								key={role.name}
								className="flex flex-col overflow-hidden rounded-xl border border-border bg-card"
							>
								<div
									className={`flex h-20 items-end p-3 ${role.bgClass} ${role.fgClass}`}
								>
									<span className="text-lg font-semibold">Aa</span>
								</div>
								<div className="flex flex-col gap-0.5 p-3">
									<span className="text-xs font-semibold">{role.name}</span>
									<span className="font-mono text-[11px] text-muted-foreground">
										{role.tokens}
									</span>
								</div>
							</div>
						))}
					</div>
				</section>

				{/* Button Hierarchies */}
				<section className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="text-lg font-semibold">Figma Button Hierarchies</h2>
						<p className="text-sm text-muted-foreground">
							The 3 core button styles from Figma: Primary, Secondary, and
							Tertiary.
						</p>
					</div>
					<div className="grid gap-4 sm:grid-cols-3">
						{buttonHierarchies.map((item) => (
							<div
								key={item.variant}
								className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-4"
							>
								<div className="flex flex-col gap-1">
									<div className="flex items-center justify-between gap-2">
										<span className="text-sm font-semibold">{item.label}</span>
										<code className="font-mono text-xs text-muted-foreground">
											variant=&quot;{item.variant}&quot;
										</code>
									</div>
									<p className="text-xs text-muted-foreground">
										{item.description}
									</p>
								</div>
								<div>
									<Button variant={item.variant}>
										<IconLink data-icon="inline-start" />
										Button CTA
										<IconArrowRight data-icon="inline-end" />
									</Button>
								</div>
							</div>
						))}
					</div>
					<div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4">
						<span className="mr-2 font-mono text-xs text-muted-foreground">
							Utility variants:
						</span>
						{utilityVariants.map((item) => (
							<Button key={item.variant} variant={item.variant} size="sm">
								{item.label}
							</Button>
						))}
					</div>
				</section>

				{/* Size Ladder */}
				<section className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="text-lg font-semibold">Button Size Ladder</h2>
						<p className="text-sm text-muted-foreground">
							Six production sizes matching Figma&apos;s XS (30px) through 2XL
							(56px) scale.
						</p>
					</div>
					<div className="flex flex-wrap items-end gap-6 rounded-xl border border-border bg-card p-6">
						{buttonSizes.map((item) => (
							<div key={item.size} className="flex flex-col items-start gap-2">
								<Button size={item.size}>
									<IconPlus data-icon="inline-start" />
									Button CTA
								</Button>
								<span className="font-mono text-xs text-muted-foreground">
									{item.label} · {item.height}
								</span>
							</div>
						))}
					</div>
				</section>

				{/* Icon & Text Configurations */}
				<section className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="text-lg font-semibold">
							Icon &amp; Label Configurations
						</h2>
						<p className="text-sm text-muted-foreground">
							Four flexible content patterns from the Figma component notes.
						</p>
					</div>
					<div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-6">
						<Button>
							<IconLink data-icon="inline-start" />
							Two icons
							<IconArrowRight data-icon="inline-end" />
						</Button>
						<Button>
							<IconDownload data-icon="inline-start" />
							Left icon
						</Button>
						<Button>
							Right icon
							<IconArrowRight data-icon="inline-end" />
						</Button>
						<Button>Text only</Button>
						<Button size="icon" aria-label="Settings">
							<IconSettings />
						</Button>
						<Button variant="secondary" size="icon" aria-label="Confirm">
							<IconCheck />
						</Button>
						<Button variant="outline" size="icon" aria-label="Add item">
							<IconPlus />
						</Button>
					</div>
				</section>

				{/* State Matrix */}
				<section className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="text-lg font-semibold">State Matrix</h2>
						<p className="text-sm text-muted-foreground">
							Pinned visual states across all variants without requiring pointer
							interaction.
						</p>
					</div>
					<div className="rounded-xl border border-border bg-card p-6">
						<StateMatrix
							rows={matrixVariants}
							states={figmaStates}
							render={(variant, state) => (
								<Button variant={variant} {...previewState(state)}>
									<IconLink data-icon="inline-start" />
									Button CTA
									<IconArrowRight data-icon="inline-end" />
								</Button>
							)}
						/>
					</div>
				</section>

				{/* Edge Cases */}
				<section className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="text-lg font-semibold">Edge Cases</h2>
						<p className="text-sm text-muted-foreground">
							Loading composition and long-label handling.
						</p>
					</div>
					<div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-6">
						<Button disabled>
							<IconLoader2 data-icon="inline-start" className="animate-spin" />
							Saving changes...
						</Button>
						<Button variant="destructive">
							<IconTrash data-icon="inline-start" />
							Delete workspace permanently
						</Button>
						<Button variant="outline" className="max-w-48">
							<span className="truncate">
								Very long button label that truncates cleanly
							</span>
						</Button>
					</div>
				</section>

				{/* Typography */}
				<section className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="text-lg font-semibold">Typography</h2>
						<p className="text-sm text-muted-foreground">
							Semantic scale built on Poppins (--font-sans) and Geist Mono
							(--font-mono).
						</p>
					</div>
					<div className="divide-y divide-border rounded-xl border border-border bg-card">
						{typographyScale.map((item) => (
							<div
								key={item.token}
								className="flex flex-col gap-1.5 p-5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
							>
								<div className="flex shrink-0 flex-col gap-0.5 sm:w-64">
									<code className="font-mono text-xs font-medium text-primary">
										.{item.token}
									</code>
									<span className="font-mono text-[11px] text-muted-foreground">
										{item.spec}
									</span>
								</div>
								<p className={`${item.token} min-w-0 flex-1`}>{item.sample}</p>
							</div>
						))}
					</div>
				</section>

				{/* Reusable Data Table */}
				<section className="flex flex-col gap-5">
					<div className="flex flex-col gap-1">
						<h2 className="text-lg font-semibold">Data Table</h2>
						<p className="text-sm text-muted-foreground">
							Reusable @tanstack/react-table system with tinted header, row
							selection, bulk actions, sorting, search, and pagination.
						</p>
					</div>
					<DataTableShowcase />
				</section>
			</main>
		</div>
	);
}

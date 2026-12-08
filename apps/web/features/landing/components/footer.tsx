"use client";

import Image from "next/image";
import Link from "next/link";
import { FOOTER_COLUMNS } from "../landing-data";
import { ScrollLink } from "../motion";

export function LandingFooter() {
	return (
		<footer
			id="footer"
			className="border-t border-white/5 bg-[#10343a] px-7 pt-14 pb-7 text-[#f7fbfb]"
		>
			<div className="mx-auto mb-14 grid max-w-[1200px] grid-cols-2 gap-x-5 gap-y-7 md:grid-cols-[2fr_1fr_1fr_1fr_1fr] md:gap-8">
				<div className="col-span-2 md:col-span-1">
					<Link
						href="/"
						className="mb-4 inline-flex items-center focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68]"
						aria-label="Assistra Home"
					>
						<Image
							src="/white_logo_name.svg"
							alt="Assistra"
							width={132}
							height={27}
							className="h-7 w-auto"
						/>
					</Link>
					<p className="max-w-[240px] text-[13px] leading-[1.5] text-[#b6c8ca]">
						AI ecommerce automation. Run your catalog, not your busywork.
					</p>
				</div>

				{FOOTER_COLUMNS.map((col) => (
					<div key={col.heading}>
						<h5 className="mb-5 text-xs font-semibold tracking-[0.02em] text-white uppercase">
							{col.heading}
						</h5>
						<div className="flex flex-col gap-3">
							{col.links.map((link) => (
								<ScrollLink
									key={link.label}
									href={link.href}
									className="text-[13px] text-[#b6c8ca] transition-colors hover:text-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68]"
								>
									{link.label}
								</ScrollLink>
							))}
						</div>
					</div>
				))}
			</div>

			<div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-[#b6c8ca] sm:flex-row sm:items-center">
				<div>© 2025 Assistra, Inc.</div>
				<div className="flex gap-6">
					<Link
						href="#"
						className="transition-colors hover:text-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68]"
					>
						Privacy
					</Link>
					<Link
						href="#"
						className="transition-colors hover:text-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68]"
					>
						Terms
					</Link>
					<Link
						href="#"
						className="transition-colors hover:text-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#f2cc68]"
					>
						Security
					</Link>
				</div>
			</div>
		</footer>
	);
}

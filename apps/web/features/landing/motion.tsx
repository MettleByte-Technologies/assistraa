"use client";

import { animate, MotionConfig } from "motion/react";
import Link, { type LinkProps } from "next/link";
import {
	type AnchorHTMLAttributes,
	type ReactNode,
	useEffect,
	useState,
} from "react";

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

let activeScrollAnimation: { stop: () => void } | null = null;

export function scrollToHash(href: string, offset = 16): boolean {
	if (typeof window === "undefined" || !href.startsWith("#")) return false;

	if (href === "#") {
		if (prefersReducedMotion()) {
			window.scrollTo(0, 0);
			return true;
		}
		activeScrollAnimation?.stop();
		activeScrollAnimation = animate(window.scrollY, 0, {
			duration: 0.7,
			ease: [0.22, 1, 0.36, 1],
			onUpdate: (latest) => window.scrollTo(0, latest),
		});
		return true;
	}

	const target = document.getElementById(href.slice(1));
	if (!target) return false;

	const targetY = Math.max(
		0,
		target.getBoundingClientRect().top + window.scrollY - offset,
	);

	if (prefersReducedMotion()) {
		window.scrollTo(0, targetY);
		return true;
	}

	activeScrollAnimation?.stop();

	const cancelOnInput = () => {
		activeScrollAnimation?.stop();
		cleanup();
	};

	const cleanup = () => {
		window.removeEventListener("wheel", cancelOnInput);
		window.removeEventListener("touchstart", cancelOnInput);
	};

	window.addEventListener("wheel", cancelOnInput, {
		passive: true,
		once: true,
	});
	window.addEventListener("touchstart", cancelOnInput, {
		passive: true,
		once: true,
	});

	activeScrollAnimation = animate(window.scrollY, targetY, {
		duration: 0.75,
		ease: [0.22, 1, 0.36, 1],
		onUpdate: (latest) => window.scrollTo(0, latest),
		onComplete: cleanup,
	});

	return true;
}

export function LandingMotionProvider({ children }: { children: ReactNode }) {
	return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

type ScrollLinkProps = LinkProps &
	Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> & {
		href: string;
		scrollOffset?: number;
	};

export function ScrollLink({
	href,
	scrollOffset = 16,
	onClick,
	children,
	...props
}: ScrollLinkProps) {
	return (
		<Link
			href={href}
			onClick={(e) => {
				if (href.startsWith("#")) {
					e.preventDefault();
					scrollToHash(href, scrollOffset);
				}
				onClick?.(e);
			}}
			{...props}
		>
			{children}
		</Link>
	);
}

interface UseCountUpOptions {
	target: number;
	active: boolean;
	duration?: number;
	decimals?: number;
}

export function useCountUp({
	target,
	active,
	duration = 1000,
	decimals = 0,
}: UseCountUpOptions): string {
	const [value, setValue] = useState(0);

	useEffect(() => {
		if (!active) {
			setValue(0);
			return;
		}

		if (prefersReducedMotion()) {
			setValue(target);
			return;
		}

		let rafId = 0;
		let start: number | null = null;

		const step = (ts: number) => {
			if (start === null) start = ts;
			const progress = Math.min(1, (ts - start) / duration);
			const eased = 1 - (1 - progress) ** 3;
			setValue(target * eased);
			if (progress < 1) {
				rafId = requestAnimationFrame(step);
			} else {
				setValue(target);
			}
		};

		rafId = requestAnimationFrame(step);
		return () => cancelAnimationFrame(rafId);
	}, [target, active, duration]);

	if (decimals > 0) {
		return value.toFixed(decimals);
	}
	return Math.round(value).toLocaleString("en-US");
}

export function useTypewriter(fullText: string, active: boolean): string {
	const [displayed, setDisplayed] = useState(fullText);

	useEffect(() => {
		if (!active) {
			setDisplayed("");
			return;
		}

		if (prefersReducedMotion()) {
			setDisplayed(fullText);
			return;
		}

		setDisplayed("");
		let idx = 0;
		const chunk = fullText.length > 200 ? 3 : fullText.length > 90 ? 2 : 1;
		let timer: ReturnType<typeof setTimeout>;

		const tick = () => {
			idx += chunk;
			setDisplayed(fullText.slice(0, idx));
			if (idx < fullText.length) {
				timer = setTimeout(tick, 12);
			}
		};

		timer = setTimeout(tick, 120);
		return () => clearTimeout(timer);
	}, [fullText, active]);

	return displayed;
}

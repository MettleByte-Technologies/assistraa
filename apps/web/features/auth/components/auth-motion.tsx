"use client";

import { cn } from "@workspace/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";

interface FieldErrorMessageProps {
	message?: string | null;
	className?: string;
}

export function FieldErrorMessage({
	message,
	className,
}: FieldErrorMessageProps) {
	return (
		<AnimatePresence initial={false}>
			{message ? (
				<motion.p
					key={message}
					role="alert"
					initial={{ opacity: 0, height: 0, y: -4 }}
					animate={{ opacity: 1, height: "auto", y: 0 }}
					exit={{ opacity: 0, height: 0, y: -4 }}
					transition={{ duration: 0.18, ease: "easeOut" }}
					className={cn(
						"text-xs font-normal leading-[1.4] text-destructive",
						className,
					)}
				>
					{message}
				</motion.p>
			) : null}
		</AnimatePresence>
	);
}

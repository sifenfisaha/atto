"use client";

import { cn } from "@mail/ui/lib/utils";
import { ArrowUpRight } from "lucide-react";
import { motion } from "motion/react";
import { useId, useState } from "react";

import { ease, useReducedMotion } from "@/components/motion";
import { SETUP_STEPS } from "@/components/stage";

/*
 * What the two ways of setting records automatically share: the card they
 * sit in, how focus follows it, and a few words.
 */

/** The steps that publish records, and so can have them set automatically. */
export type Step = "ownership" | "dns";

/** The other way, which is always there under the card. */
export const BY_HAND: Record<Step, string> = {
	ownership: "add the record yourself below",
	dns: "add the records yourself below",
};

export const count = (n: number, one: string, many = `${one}s`) =>
	`${n} ${n === 1 ? one : many}`;

/**
 * Moves keyboard and screen-reader focus to whatever just arrived, and
 * brings it into view when it's off screen.
 */
export function focusOnArrival(node: HTMLElement | null) {
	if (!node) return;
	node.focus({ preventScroll: true });
	node.scrollIntoView({
		block: "nearest",
		behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
			? "instant"
			: "smooth",
	});
}

/**
 * The card an automatic setup lives in: the step's colour, a title, and a
 * body that grows and shrinks with what it holds so the page under it glides
 * instead of jumping.
 */
export function SetupCard({
	step,
	icon,
	title,
	titleKey,
	focusTitle = false,
	aside,
	children,
}: {
	step: Step;
	icon: React.ReactNode;
	title: string;
	/** Changes when the card moves on, so the title takes focus again. */
	titleKey?: string;
	focusTitle?: boolean;
	aside?: React.ReactNode;
	children: React.ReactNode;
}) {
	const id = useId();
	const reduce = useReducedMotion();
	const [height, setHeight] = useState<number | null>(null);
	const measure = (node: HTMLDivElement | null) => {
		if (!node) return;
		const observer = new ResizeObserver(() => setHeight(node.offsetHeight));
		observer.observe(node);
		return () => observer.disconnect();
	};
	const tint = SETUP_STEPS.find((item) => item.id === step)?.tint;
	return (
		<section
			aria-labelledby={id}
			className="border-border bg-panel rounded-xl border"
		>
			<div className="border-border flex min-h-[52px] items-center gap-2.5 border-b px-4 py-3">
				<span
					aria-hidden
					className={cn(
						"grid size-7 shrink-0 place-items-center rounded-[8px] text-white [&_svg]:size-4",
						tint,
					)}
				>
					{icon}
				</span>
				<h2
					key={titleKey}
					id={id}
					ref={focusTitle ? focusOnArrival : undefined}
					tabIndex={-1}
					className="min-w-0 scroll-my-6 text-[14px] font-medium outline-none"
				>
					{title}
				</h2>
				{aside ? <span className="ml-auto shrink-0">{aside}</span> : null}
			</div>
			<motion.div
				initial={false}
				animate={{ height: height ?? "auto" }}
				transition={reduce ? { duration: 0 } : { duration: 0.34, ease }}
				className="overflow-hidden"
			>
				<div ref={measure} className="px-4 py-4 text-[13.5px] leading-relaxed">
					{children}
				</div>
			</motion.div>
		</section>
	);
}

export const Fastest = () => (
	<span className="bg-brand/12 text-brand rounded-md px-2 py-0.5 text-[11.5px] font-medium">
		Fastest
	</span>
);

/** A link to the DNS host's dashboard, written like the others in the setup. */
export function Out({
	href,
	children,
	className,
}: {
	href: string;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<a
			href={href}
			target="_blank"
			rel="noreferrer"
			className={cn(
				"focus-ring text-foreground inline-flex items-center gap-1 rounded font-medium hover:underline",
				className,
			)}
		>
			{children}
			<ArrowUpRight className="size-3.5" />
			<span className="sr-only">(opens in a new tab)</span>
		</a>
	);
}

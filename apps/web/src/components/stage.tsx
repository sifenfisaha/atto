"use client";

import { cn } from "@mail/ui/lib/utils";
import {
	AtSign,
	Check,
	Globe,
	type LucideIcon,
	Moon,
	Send,
	ShieldCheck,
	Sun,
	Waypoints,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

import { ease, useReducedMotion } from "./motion";

/**
 * The setup steps, each with the chip colour the landing page's product tour
 * gives it (apps/site hero-stage). The sign-up stage lists them; the guided
 * setup walks through them.
 */
export const SETUP_STEPS = [
	{ id: "domain", label: "Domain", icon: Globe, tint: "bg-[#3b6ef5]" },
	{
		id: "ownership",
		label: "Ownership",
		icon: ShieldCheck,
		tint: "bg-[#8b5cf6]",
	},
	{ id: "addresses", label: "Addresses", icon: AtSign, tint: "bg-[#f0782d]" },
	{ id: "dns", label: "Switch DNS", icon: Waypoints, tint: "bg-[#2fa36b]" },
	{ id: "test", label: "Test", icon: Send, tint: "bg-brand" },
] as const satisfies readonly {
	id: string;
	label: string;
	icon: LucideIcon;
	tint: string;
}[];

export type SetupStepId = (typeof SETUP_STEPS)[number]["id"];

/** A step's tinted square icon, as on the landing page's tour tabs. */
export function StepGlyph({
	step,
	done,
	size = "md",
}: {
	step: (typeof SETUP_STEPS)[number];
	done?: boolean;
	size?: "md" | "lg";
}) {
	const Icon = done ? Check : step.icon;
	return (
		<span
			aria-hidden
			className={cn(
				"grid shrink-0 place-items-center text-white",
				size === "lg" ? "size-7 rounded-[8px]" : "size-[18px] rounded-[5px]",
				step.tint,
			)}
		>
			<Icon
				className={size === "lg" ? "size-4" : "size-3"}
				strokeWidth={2.25}
			/>
		</span>
	);
}

/** The window frame the landing page draws its product pictures in. */
export function Window({
	title,
	children,
	className,
}: {
	title: React.ReactNode;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			className={cn(
				"border-border bg-panel text-foreground flex flex-col overflow-hidden rounded-xl border text-left text-[12.5px] shadow-[0_30px_80px_-20px_rgb(0_0_0/0.35)]",
				className,
			)}
		>
			<div className="border-border flex h-10 shrink-0 items-center gap-2 border-b px-4">
				<span className="flex gap-1.5">
					<span className="bg-active size-2.5 rounded-full" />
					<span className="bg-active size-2.5 rounded-full" />
					<span className="bg-active size-2.5 rounded-full" />
				</span>
				<span className="text-muted-foreground ml-3 min-w-0 truncate font-medium">
					{title}
				</span>
			</div>
			{children}
		</div>
	);
}

/**
 * The stage's two-line headline. The second line sits on a chip of deeper
 * aurora, the way the landing page's headline does. The copy crossfades when
 * its key changes, so each step can say its own thing without the stage
 * jumping.
 */
export function StageCopy({
	id,
	title,
	accent,
	body,
}: {
	id: string;
	title: string;
	accent: string;
	body?: React.ReactNode;
}) {
	const reduce = useReducedMotion();
	return (
		<div className="relative min-h-[176px]">
			<AnimatePresence mode="wait" initial={false}>
				<motion.div
					key={id}
					initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
					animate={{
						opacity: 1,
						y: 0,
						transition: { duration: 0.5, ease },
					}}
					exit={
						reduce
							? { opacity: 0 }
							: { opacity: 0, y: -8, transition: { duration: 0.16 } }
					}
				>
					<h2 className="text-stage-ink text-[clamp(30px,2.7vw,42px)] leading-[1.26] font-medium tracking-[-0.035em]">
						{title}
						<br />
						<span className="aurora aurora-chip -ml-0.5 inline-block rounded-[14px] px-3.5 pb-[0.07em] leading-[1.14] font-semibold italic">
							{accent}
						</span>
					</h2>
					{body ? (
						<p className="text-stage-ink/70 mt-5 max-w-[42ch] text-[15px] leading-relaxed text-pretty">
							{body}
						</p>
					) : null}
				</motion.div>
			</AnimatePresence>
		</div>
	);
}

export function ThemeToggle() {
	const { resolvedTheme, setTheme } = useTheme();
	// The theme is only known in the browser; render a stable icon until then.
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const dark = mounted && resolvedTheme === "dark";

	return (
		<button
			type="button"
			aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
			onClick={() => setTheme(dark ? "light" : "dark")}
			className="focus-ring text-muted-foreground hover:bg-hover hover:text-foreground grid size-10 place-items-center rounded-lg transition-colors"
		>
			{dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
		</button>
	);
}

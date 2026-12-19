import type { Transition, Variants } from "motion/react";
import { useSyncExternalStore } from "react";

const REDUCE = "(prefers-reduced-motion: reduce)";

/**
 * Whether the person asked for less motion. Unlike motion's own hook it is
 * false while hydrating, so server and client render the same first frame,
 * then it switches once the page is live.
 */
export function useReducedMotion() {
	return useSyncExternalStore(
		(onChange) => {
			const query = window.matchMedia(REDUCE);
			query.addEventListener("change", onChange);
			return () => query.removeEventListener("change", onChange);
		},
		() => window.matchMedia(REDUCE).matches,
		() => false,
	);
}

/** The main ease: quick to start, long soft landing. */
export const ease = [0.16, 1, 0.3, 1] as const;

export const spring: Transition = {
	type: "spring",
	stiffness: 520,
	damping: 40,
};

/** A whole step slides in from the side it was asked for. */
export const stepVariants: Variants = {
	enter: (direction: number) => ({ opacity: 0, x: direction * 28 }),
	center: { opacity: 1, x: 0, transition: { duration: 0.42, ease } },
	exit: (direction: number) => ({
		opacity: 0,
		x: direction * -20,
		transition: { duration: 0.18, ease: [0.4, 0, 1, 1] },
	}),
};

/** The same, without movement, for people who ask for less motion. */
export const fadeVariants: Variants = {
	enter: { opacity: 0 },
	center: { opacity: 1, transition: { duration: 0.2 } },
	exit: { opacity: 0, transition: { duration: 0.12 } },
};

export const staggerList: Variants = {
	hidden: {},
	visible: { transition: { staggerChildren: 0.04, delayChildren: 0.06 } },
};

export const riseIn: Variants = {
	hidden: { opacity: 0, y: 10 },
	visible: { opacity: 1, y: 0, transition: { duration: 0.32, ease } },
};

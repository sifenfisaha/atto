"use client";

import { cn } from "@mail/ui/lib/utils";
import { ArrowLeft } from "lucide-react";
import { motion } from "motion/react";

import { FormHeading } from "@/components/auth-shell";
import { BigButton } from "@/components/form";
import {
	ease,
	riseIn,
	staggerList,
	useReducedMotion,
} from "@/components/motion";
import { SETUP_STEPS, StepGlyph } from "@/components/stage";

import { indexOf, type StepId } from "./model";

/**
 * A step: heading, body and a footer of actions, inside a form so Enter does
 * the primary action. The pieces rise in one after another.
 */
export function StepFrame({
	eyebrow,
	title,
	description,
	children,
	footer,
	onSubmit,
	onBack,
}: {
	eyebrow?: React.ReactNode;
	title: string;
	description?: React.ReactNode;
	children: React.ReactNode;
	footer: React.ReactNode;
	onSubmit?: () => void;
	onBack?: () => void;
}) {
	const reduce = useReducedMotion();
	return (
		<form
			noValidate
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit?.();
			}}
		>
			<motion.div
				variants={reduce ? undefined : staggerList}
				initial="hidden"
				animate="visible"
			>
				<motion.div variants={reduce ? undefined : riseIn}>
					<FormHeading
						eyebrow={eyebrow}
						title={title}
						description={description}
						focusable
					/>
				</motion.div>
				<motion.div
					variants={reduce ? undefined : riseIn}
					className="flex flex-col gap-5"
				>
					{children}
				</motion.div>
				<motion.div
					variants={reduce ? undefined : riseIn}
					className="mt-8 flex flex-wrap items-center gap-2"
				>
					{onBack ? (
						<BigButton tone="ghost" onClick={onBack} className="-ml-2 px-3">
							<ArrowLeft />
							Back
						</BigButton>
					) : null}
					<div className="ml-auto flex flex-wrap items-center justify-end gap-2">
						{footer}
					</div>
				</motion.div>
			</motion.div>
		</form>
	);
}

/**
 * "Step 2 of 5" and a bar per step in that step's colour: full when done,
 * partly filled for the current one, empty ahead.
 */
export function StepProgress({ step }: { step: StepId }) {
	const reduce = useReducedMotion();
	const index = indexOf(step);
	const done = step === "done";
	const current = SETUP_STEPS[Math.min(index, SETUP_STEPS.length - 1)];
	return (
		<div className="mb-9">
			<div className="flex items-center gap-2 text-[13px]">
				{done || !current ? null : <StepGlyph step={current} />}
				<span className="font-medium tabular-nums">
					{done
						? "All steps done"
						: `Step ${index + 1} of ${SETUP_STEPS.length}`}
				</span>
				{done || !current ? null : (
					<span className="text-muted-foreground">· {current.label}</span>
				)}
			</div>
			<ol
				aria-label="Setup progress"
				className="mt-3 grid gap-1.5"
				style={{
					gridTemplateColumns: `repeat(${SETUP_STEPS.length}, minmax(0, 1fr))`,
				}}
			>
				{SETUP_STEPS.map((item, position) => {
					const state =
						position < index
							? "complete"
							: position === index
								? "current"
								: "upcoming";
					return (
						<li
							key={item.id}
							aria-current={state === "current" ? "step" : undefined}
							className="bg-active relative h-1 overflow-hidden rounded-full"
						>
							<span className="sr-only">
								{item.label}
								{state === "complete"
									? " (done)"
									: state === "current"
										? " (current)"
										: ""}
							</span>
							<motion.span
								aria-hidden
								className={cn(
									"absolute inset-0 origin-left rounded-full",
									item.tint,
								)}
								initial={false}
								animate={{
									scaleX:
										state === "complete" ? 1 : state === "current" ? 0.5 : 0,
								}}
								transition={
									reduce
										? { duration: 0 }
										: {
												duration: 0.55,
												ease,
												delay: state === "current" ? 0.15 : 0,
											}
								}
							/>
						</li>
					);
				})}
			</ol>
		</div>
	);
}

/** A quiet bordered panel for help and notes inside a step. */
export function Note({
	icon,
	title,
	children,
	tone = "neutral",
	className,
}: {
	icon?: React.ReactNode;
	title?: React.ReactNode;
	children?: React.ReactNode;
	tone?: "neutral" | "warning" | "success";
	className?: string;
}) {
	return (
		<div
			className={cn(
				"flex gap-3 rounded-xl border px-4 py-3.5 text-[13.5px] leading-relaxed",
				tone === "warning"
					? "border-warning/30 bg-warning/[0.06]"
					: tone === "success"
						? "border-success/30 bg-success/[0.06]"
						: "border-border bg-panel",
				className,
			)}
		>
			{icon ? (
				<span
					className={cn(
						"mt-0.5 shrink-0 [&_svg]:size-4",
						tone === "warning"
							? "text-warning"
							: tone === "success"
								? "text-success"
								: "text-muted-foreground",
					)}
				>
					{icon}
				</span>
			) : null}
			<div className="min-w-0 flex-1">
				{title ? <p className="font-medium">{title}</p> : null}
				{children ? (
					<div className={cn("text-muted-foreground", title && "mt-0.5")}>
						{children}
					</div>
				) : null}
			</div>
		</div>
	);
}

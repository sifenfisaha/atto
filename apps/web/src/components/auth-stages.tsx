"use client";

import { cn } from "@mail/ui/lib/utils";
import { Check, Inbox, Mail, UserRound } from "lucide-react";
import { motion } from "motion/react";

import { ease, useReducedMotion } from "./motion";
import { SETUP_STEPS, StageCopy, StepGlyph, Window } from "./stage";

const PATH_NOTES: Record<(typeof SETUP_STEPS)[number]["id"], string> = {
	domain: "Tell us the domain. We look up where its DNS lives.",
	ownership: "Add one TXT record to show it's yours.",
	addresses: "Create hello@, your name, or both.",
	dns: "Move its mail records, with a file to import where your DNS host takes one.",
	test: "Send a message in and one out.",
};

/**
 * The sign-up stage: what happens after the account exists, so the time it
 * takes is clear before anyone commits to it.
 */
export function PathStage({ stage }: { stage: "account" | "code" }) {
	const reduce = useReducedMotion();
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<StageCopy
				id={stage}
				title={stage === "account" ? "Email at your domain." : "One code,"}
				accent={
					stage === "account" ? "Set up in minutes." : "then your domain."
				}
				body={
					stage === "account"
						? "Free to start, no card needed. Your domain stays where it is registered; you only change a few DNS records."
						: "The code proves the address is yours. Next, the setup walks you through moving your domain's mail."
				}
			/>
			<motion.ol
				initial="hidden"
				animate="visible"
				variants={{
					visible: {
						transition: { staggerChildren: 0.06, delayChildren: 0.2 },
					},
				}}
				className="mt-auto grid max-w-[460px] gap-1.5"
				aria-label="What setup involves"
			>
				<PathRow
					glyph={
						<span
							aria-hidden
							className="bg-primary text-primary-foreground grid size-7 shrink-0 place-items-center rounded-[8px]"
						>
							{stage === "code" ? (
								<Mail className="size-4" strokeWidth={2.25} />
							) : (
								<UserRound className="size-4" strokeWidth={2.25} />
							)}
						</span>
					}
					title={
						stage === "code" ? "Confirm your email" : "Create your account"
					}
					note={
						stage === "code"
							? "Enter the 6-digit code we sent."
							: "Your name, email and a password."
					}
					current
				/>
				{SETUP_STEPS.map((step) => (
					<PathRow
						key={step.id}
						glyph={<StepGlyph step={step} size="lg" />}
						title={step.label}
						note={PATH_NOTES[step.id]}
					/>
				))}
				<motion.li
					variants={
						reduce
							? undefined
							: {
									hidden: { opacity: 0 },
									visible: { opacity: 1, transition: { duration: 0.4 } },
								}
					}
					className="text-stage-ink/65 mt-3 px-1 text-[13px]"
				>
					About ten minutes of work. DNS changes then take minutes to a few
					hours to spread, and you don't have to wait for them.
				</motion.li>
			</motion.ol>
		</div>
	);
}

function PathRow({
	glyph,
	title,
	note,
	current,
}: {
	glyph: React.ReactNode;
	title: string;
	note: string;
	current?: boolean;
}) {
	const reduce = useReducedMotion();
	return (
		<motion.li
			variants={
				reduce
					? undefined
					: {
							hidden: { opacity: 0, y: 10 },
							visible: {
								opacity: 1,
								y: 0,
								transition: { duration: 0.4, ease },
							},
						}
			}
			aria-current={current ? "step" : undefined}
			className={cn(
				"flex items-center gap-3 rounded-xl px-3 py-2.5 backdrop-blur-md",
				current
					? "bg-panel text-foreground shadow-[0_4px_16px_rgb(0_0_0/0.12)]"
					: "bg-panel/45 text-foreground/80",
			)}
		>
			{glyph}
			<div className="min-w-0">
				<p className="text-[13.5px] font-medium">{title}</p>
				<p className="text-muted-foreground truncate text-[12.5px]">{note}</p>
			</div>
		</motion.li>
	);
}

const THREADS = [
	{
		from: "Maya Okafor",
		subject: "Contract for the spring launch",
		time: "9:41",
		unread: true,
	},
	{
		from: "Daniel Reyes",
		subject: "Re: Invoice 2041",
		time: "9:12",
		unread: true,
	},
	{ from: "Studio North", subject: "Your proofs are ready", time: "8:30" },
	{ from: "Lena Fischer", subject: "Thursday works", time: "Tue" },
	{ from: "Billing", subject: "Receipt for November", time: "Mon" },
];

/** The sign-in stage: the product they are signing in to. */
export function InboxStage({
	title = "Welcome back.",
	accent = "Your inbox is waiting.",
	body,
}: {
	title?: string;
	accent?: string;
	body?: string;
}) {
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<StageCopy id={title} title={title} accent={accent} body={body} />
			<div
				className="rise mt-auto max-w-[520px]"
				style={{ "--delay": "240ms" } as React.CSSProperties}
			>
				<Window
					title={
						<span className="flex items-center gap-2">
							<Inbox className="size-3.5" />
							Inbox
						</span>
					}
				>
					<div aria-hidden className="select-none">
						{THREADS.map((thread) => (
							<div
								key={thread.subject}
								className="border-border flex items-center gap-2.5 border-b px-3 py-2.5 last:border-b-0"
							>
								<span className="flex w-2 shrink-0 justify-center">
									{thread.unread ? (
										<span className="bg-brand size-1.5 rounded-full" />
									) : null}
								</span>
								<span
									className={cn(
										"w-28 shrink-0 truncate",
										thread.unread ? "font-semibold" : "text-foreground/85",
									)}
								>
									{thread.from}
								</span>
								<span
									className={cn(
										"min-w-0 flex-1 truncate",
										thread.unread ? "text-foreground" : "text-muted-foreground",
									)}
								>
									{thread.subject}
								</span>
								<span className="text-subtle shrink-0 text-[11.5px]">
									{thread.time}
								</span>
							</div>
						))}
					</div>
				</Window>
			</div>
		</div>
	);
}

/** A row in a done list: a green check and a sentence. */
export function CheckRow({ children }: { children: React.ReactNode }) {
	return (
		<li className="flex items-center gap-2.5 text-[13.5px]">
			<span className="bg-success/15 text-success grid size-5 shrink-0 place-items-center rounded-full">
				<Check className="size-3" strokeWidth={2.75} />
			</span>
			{children}
		</li>
	);
}

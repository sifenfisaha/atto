"use client";

import { cn } from "@mail/ui/lib/utils";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Check, Clock, Hourglass } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { BigButton, FormError } from "@/components/form";
import { riseIn, staggerList, useReducedMotion } from "@/components/motion";
import { client } from "@/utils/orpc";

import { useFlow } from "../flow";
import { recordProgress, standing } from "../model";
import { useCheck } from "../queries";
import { DrawnCheck } from "./ownership";

export function DoneStep() {
	const router = useRouter();
	const reduce = useReducedMotion();
	const { facts, live, back } = useFlow();
	const domain = facts.domain;
	// Keeps checking while anything is still on its way, then stops.
	const check = useCheck(domain?.id ?? null, { watch: "records" });
	const result = check.data?.ok ? check.data.data : undefined;
	const progress = recordProgress(result);
	const sending = result?.sending ?? domain?.sending ?? null;
	const state = standing(result);

	// Reaching this step is finishing setup. `complete` keeps the first time,
	// so running it again on a revisit changes nothing.
	const complete = useMutation({
		mutationFn: () => client.onboarding.complete(),
	});
	const started = useRef(false);
	useEffect(() => {
		if (started.current) return;
		started.current = true;
		complete.mutate();
	}, [complete]);

	if (!domain) return null;
	const dnsHost = domain.providers.dns?.name;
	const count = facts.addresses.length;
	const items: { done: boolean; text: string }[] = [
		{ done: true, text: `${domain.name} is verified as yours` },
		{
			done: true,
			text: `${count} ${count === 1 ? "address" : "addresses"}: ${facts.addresses
				.slice(0, 2)
				.map((address) => address.email.split("@")[0])
				.join(", ")}${count > 2 ? ` and ${count - 2} more` : ""}`,
		},
		result
			? progress.found === progress.total
				? { done: true, text: "Every DNS record is in place" }
				: {
						done: false,
						text: `${progress.found} of ${progress.total} DNS records found. Checking every few seconds.`,
					}
			: { done: false, text: "Checking DNS records" },
		live.arrival
			? { done: true, text: "A test message arrived" }
			: { done: false, text: "No test message yet. Send one any time." },
		...(sending === null
			? []
			: [
					sending === "ready"
						? { done: true, text: "Sending is ready" }
						: {
								done: false,
								text: "Mail to other providers waits for Amazon SES to confirm DKIM",
							},
				]),
	];
	const heading = {
		checking: {
			title: "Your setup is saved",
			body: "Checking where its DNS records stand.",
		},
		records: {
			title: "Almost there",
			body: `Add the rest of the DNS records${dnsHost ? ` at ${dnsHost}` : ""} and mail for ${domain.name} moves to Atto by itself. This page and the Domains page show where each one stands.`,
		},
		sending: {
			title: "Almost there",
			body: `Mail for ${domain.name} arrives through Atto. Mail out to other providers starts once Amazon SES confirms DKIM, usually within minutes.`,
		},
		ready: {
			title: "You're all set",
			body: `Mail for ${domain.name} arrives and leaves through Atto.`,
		},
	}[state];

	return (
		<motion.div
			variants={reduce ? undefined : staggerList}
			initial="hidden"
			animate="visible"
		>
			<motion.div variants={reduce ? undefined : riseIn} className="mb-6">
				{/* The check is drawn only once nothing is left on its way. */}
				{state === "ready" ? (
					<DrawnCheck animate className="size-16" />
				) : (
					<span
						aria-hidden
						className={cn(
							"bg-hover text-muted-foreground grid size-16 place-items-center rounded-full transition-opacity",
							state === "checking" && "opacity-0",
						)}
					>
						<Hourglass className="size-7" strokeWidth={1.75} />
					</span>
				)}
			</motion.div>
			<motion.div variants={reduce ? undefined : riseIn}>
				<h1
					tabIndex={-1}
					data-step-heading=""
					className="text-[clamp(26px,2.3vw,30px)] leading-[1.15] font-medium tracking-[-0.03em] outline-none"
				>
					{heading.title}
				</h1>
				<p className="text-muted-foreground mt-2.5 text-[14.5px] leading-relaxed">
					{heading.body}
				</p>
			</motion.div>
			<motion.ul
				variants={reduce ? undefined : staggerList}
				className="mt-7 flex flex-col gap-2"
			>
				{items.map((item) => (
					<motion.li
						key={item.text}
						variants={reduce ? undefined : riseIn}
						className="border-border bg-panel flex items-center gap-3 rounded-xl border px-3.5 py-3 text-[14px]"
					>
						<span
							className={cn(
								"grid size-6 shrink-0 place-items-center rounded-full",
								item.done
									? "bg-success/12 text-success"
									: "bg-hover text-muted-foreground",
							)}
						>
							{item.done ? (
								<Check className="size-3.5" strokeWidth={2.75} />
							) : (
								<Clock className="size-3.5" />
							)}
						</span>
						<span className={item.done ? undefined : "text-muted-foreground"}>
							{item.text}
						</span>
					</motion.li>
				))}
			</motion.ul>
			<motion.div
				variants={reduce ? undefined : riseIn}
				className="mt-8 flex flex-wrap items-center gap-3"
			>
				<BigButton tone="ghost" onClick={back} className="-ml-2 px-3">
					Back
				</BigButton>
				<BigButton
					autoFocus
					className="ml-auto"
					loading={complete.isPending}
					onClick={() => {
						router.push("/mail/inbox");
						router.refresh();
					}}
				>
					Open your inbox
					<ArrowRight />
				</BigButton>
			</motion.div>
			<div className="mt-4">
				<FormError title="Couldn't save that you finished">
					{complete.error ? (
						<>
							{complete.error.message}{" "}
							<button
								type="button"
								onClick={() => complete.mutate()}
								className="focus-ring text-foreground rounded font-medium hover:underline"
							>
								Try again
							</button>
						</>
					) : null}
				</FormError>
			</div>
		</motion.div>
	);
}

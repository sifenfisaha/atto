"use client";

import { cn } from "@mail/ui/lib/utils";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Check, Inbox, Mail, Send } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

import { CopyValue } from "@/components/dns-records";
import { BigButton, controlClass } from "@/components/form";
import { ease, useReducedMotion } from "@/components/motion";
import { Avatar } from "@/components/ui";
import { client } from "@/utils/orpc";

import { useFlow } from "../flow";
import { StepFrame } from "../frame";
import { sendingWait } from "../model";
import { useCheck, useInbox } from "../queries";

/**
 * When the test began, per address, kept for the tab's life so a refresh
 * still finds a message that arrived meanwhile.
 */
function useSince(addressId: string | null) {
	const [since, setSince] = useState<Record<string, string>>(() => {
		try {
			return JSON.parse(sessionStorage.getItem("atto-test-since") ?? "{}");
		} catch {
			return {};
		}
	});
	useEffect(() => {
		if (!addressId || since[addressId]) return;
		// A minute of slack catches a message sent while the page was loading.
		const next = {
			...since,
			[addressId]: new Date(Date.now() - 60_000).toISOString(),
		};
		sessionStorage.setItem("atto-test-since", JSON.stringify(next));
		setSince(next);
	}, [addressId, since]);
	const value = addressId ? since[addressId] : undefined;
	return value ? new Date(value) : null;
}

export function TestStep() {
	const { facts, go, back, finishLater, finishing, live, setLive } = useFlow();
	const reduce = useReducedMotion();
	const domain = facts.domain;
	const [addressId, setAddressId] = useState(facts.addresses[0]?.id ?? null);
	const address = facts.addresses.find((item) => item.id === addressId);
	const since = useSince(addressId);
	const inbox = useInbox(addressId, since);
	const message = inbox.data?.ok ? inbox.data.data.message : null;

	const check = useCheck(domain?.id ?? null, { watch: "sending" });
	const result = check.data?.ok ? check.data.data : undefined;
	const sending = result?.sending ?? domain?.sending ?? null;
	// Amazon SES refuses mail to other providers until it confirms DKIM,
	// and it can only do that once its DKIM records are in DNS.
	const blocked = sending === "pending" ? sendingWait(result) : null;
	const mx = result?.records.find((record) => record.type === "MX");

	const [to, setTo] = useState(() =>
		domain && facts.user.email.endsWith(`@${domain.name}`)
			? ""
			: facts.user.email,
	);
	const send = useMutation({
		mutationFn: (input: { addressId: string; to: string }) =>
			client.onboarding.sendTest(input),
		onSuccess: (_, input) =>
			setLive((current) => ({ ...current, sentTo: input.to })),
	});

	useEffect(() => {
		if (message) setLive((current) => ({ ...current, arrival: message }));
	}, [message, setLive]);

	if (!domain || !address) return null;
	const sendTest = () => {
		if (addressId && to.includes("@") && !blocked)
			send.mutate({ addressId, to: to.trim() });
	};
	const received = Boolean(message);
	const sent = live.sentTo !== null;
	const both = received && sent;
	const mailto = `mailto:${address.email}?subject=${encodeURIComponent("Hello from the outside")}&body=${encodeURIComponent("Testing my new address.")}`;

	return (
		<StepFrame
			title={both ? "Mail works both ways" : "Send yourself a real email"}
			description={
				both
					? "A message came in and one went out. That's the whole job."
					: "One message in and one out proves it all works. Do them in any order."
			}
			onBack={back}
			onSubmit={() => go("done")}
			footer={
				<>
					{both ? null : (
						<BigButton tone="ghost" loading={finishing} onClick={finishLater}>
							Finish later
						</BigButton>
					)}
					<BigButton
						type="submit"
						tone={both || received ? "primary" : "secondary"}
					>
						{both ? "Finish setup" : "Continue"}
						<ArrowRight />
					</BigButton>
				</>
			}
		>
			{facts.addresses.length > 1 ? (
				<label className="text-muted-foreground flex items-center gap-2 text-[13.5px]">
					<span className="shrink-0">Test with</span>
					<select
						value={addressId ?? ""}
						onChange={(event) => setAddressId(event.target.value)}
						className={cn(controlClass, "h-9 w-auto min-w-0 pr-8 text-[14px]")}
					>
						{facts.addresses.map((item) => (
							<option key={item.id} value={item.id}>
								{item.email}
							</option>
						))}
					</select>
				</label>
			) : null}

			<Card
				icon={<Inbox />}
				title="Receive"
				status={received ? "done" : "waiting"}
				statusLabel={received ? "Received" : "Waiting"}
			>
				<AnimatePresence mode="wait" initial={false}>
					{message ? (
						<motion.div
							key="arrived"
							initial={
								reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }
							}
							animate={{ opacity: 1, y: 0, scale: 1 }}
							transition={{ duration: 0.4, ease }}
						>
							<div className="border-border bg-background flex items-center gap-3 rounded-lg border px-3.5 py-3">
								<Avatar
									name={message.from.name || message.from.email}
									seed={message.from.email}
									size={32}
								/>
								<div className="min-w-0 flex-1">
									<p className="truncate text-[14px] font-medium">
										{message.from.name || message.from.email}
									</p>
									<p className="text-muted-foreground truncate text-[13px]">
										{message.subject || "(no subject)"}
									</p>
								</div>
								<span className="bg-brand size-2 shrink-0 rounded-full" />
							</div>
							<p className="text-muted-foreground mt-2.5 text-[13px]">
								It's in the inbox of {address.email}. Receiving works.
							</p>
						</motion.div>
					) : (
						<motion.div key="waiting" exit={{ opacity: 0 }}>
							<p className="text-[13.5px] leading-relaxed">
								From Gmail, Outlook or your phone, send any email to
							</p>
							<div className="border-border bg-background mt-2 flex h-11 items-center gap-2 rounded-lg border pr-1.5 pl-3.5">
								<Mail className="text-muted-foreground size-4 shrink-0" />
								<span className="min-w-0 flex-1 truncate text-[14.5px] font-medium">
									{address.email}
								</span>
								<CopyValue value={address.email} label="address" />
							</div>
							<div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
								<a
									href={mailto}
									className="focus-ring border-border bg-panel hover:bg-hover inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[13.5px] font-medium"
								>
									Open your mail app
								</a>
								<Listening />
							</div>
							{mx && mx.status !== "verified" ? (
								<p className="text-muted-foreground mt-3 text-[13px]">
									Your MX record isn't live yet, so mail still goes to the old
									place. It arrives here once the switch shows up.
								</p>
							) : null}
						</motion.div>
					)}
				</AnimatePresence>
			</Card>

			<Card
				icon={<Send />}
				title="Send"
				status={sent ? "done" : blocked ? "blocked" : "waiting"}
				statusLabel={
					sent
						? "Sent"
						: blocked === "records"
							? "Waiting on DNS"
							: blocked
								? "Waiting on Amazon SES"
								: "Ready"
				}
			>
				{sent ? (
					<p className="text-[13.5px] leading-relaxed">
						On its way to <span className="font-medium">{live.sentTo}</span>.{" "}
						<span className="text-muted-foreground">
							{received
								? "Sending works."
								: "Reply to it, and when the reply lands above, both directions are proven."}
						</span>
					</p>
				) : (
					<div>
						<label htmlFor="test-to" className="text-[13.5px]">
							Send a test from {address.email} to
						</label>
						<div className="mt-2 flex gap-2 max-sm:flex-col">
							<input
								id="test-to"
								type="email"
								value={to}
								onChange={(event) => setTo(event.target.value)}
								// This sits inside the step's form; Enter sends the test instead.
								onKeyDown={(event) => {
									if (event.key !== "Enter") return;
									event.preventDefault();
									sendTest();
								}}
								placeholder="you@gmail.com"
								autoComplete="email"
								disabled={Boolean(blocked)}
								className={controlClass}
							/>
							<BigButton
								tone="secondary"
								onClick={sendTest}
								loading={send.isPending}
								disabled={!to.includes("@") || Boolean(blocked)}
							>
								<Send />
								Send test
							</BigButton>
						</div>
						<p
							className={cn(
								"mt-2.5 text-[13px]",
								send.error ? "text-destructive" : "text-muted-foreground",
							)}
						>
							{send.error
								? send.error.message
								: blocked === "records"
									? "Mail to other providers is refused until Amazon SES confirms DKIM, and its DKIM records aren't in DNS yet. Add them in Switch DNS and this unlocks by itself."
									: blocked
										? "The DKIM records are in place. Amazon SES is confirming them, usually within minutes. Until then mail to other providers is refused, so this unlocks by itself."
										: "It asks for a reply, so answering it tests receiving too."}
						</p>
					</div>
				)}
			</Card>
		</StepFrame>
	);
}

function Card({
	icon,
	title,
	status,
	statusLabel,
	children,
}: {
	icon: React.ReactNode;
	title: string;
	status: "waiting" | "blocked" | "done";
	statusLabel: string;
	children: React.ReactNode;
}) {
	return (
		<section
			className={cn(
				"rounded-xl border transition-colors duration-500",
				status === "done"
					? "border-success/30 bg-success/[0.04]"
					: "border-border bg-panel",
			)}
		>
			<header className="flex items-center gap-2.5 px-4 pt-3.5">
				<span className="bg-hover text-muted-foreground grid size-7 place-items-center rounded-lg [&_svg]:size-3.5">
					{icon}
				</span>
				<h2 className="text-[14px] font-medium">{title}</h2>
				<span
					className={cn(
						"ml-auto inline-flex h-6 items-center gap-1 rounded-md px-2 text-[12px] font-medium",
						status === "done"
							? "bg-success/12 text-success"
							: status === "blocked"
								? "bg-warning/12 text-warning"
								: "bg-hover text-muted-foreground",
					)}
				>
					{status === "done" ? (
						<Check className="size-3" strokeWidth={2.75} />
					) : null}
					{statusLabel}
				</span>
			</header>
			<div className="px-4 pt-3 pb-4">{children}</div>
		</section>
	);
}

/** A pulse that says the inbox is being watched. */
function Listening() {
	return (
		<span
			role="status"
			className="text-muted-foreground inline-flex items-center gap-2 text-[13px]"
		>
			<span className="relative flex size-2">
				<span className="bg-brand absolute inline-flex size-full animate-ping rounded-full opacity-60" />
				<span className="bg-brand relative inline-flex size-2 rounded-full" />
			</span>
			Watching the inbox
		</span>
	);
}

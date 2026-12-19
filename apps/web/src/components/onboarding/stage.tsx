"use client";

import { cn } from "@mail/ui/lib/utils";
import { Check, Globe, Inbox, ShieldCheck } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";

import { ease, useReducedMotion } from "@/components/motion";
import { StageCopy, Window } from "@/components/stage";
import { Avatar } from "@/components/ui";

import { useFlow } from "./flow";
import {
	dnsHostLabel,
	indexOf,
	parseDomain,
	recordKind,
	recordProgress,
	type Standing,
	type StepId,
	standing,
} from "./model";
import { useCheck, useInspect } from "./queries";

type Section = "domain" | "addresses" | "records" | "inbox";

const SECTION_FOR: Record<StepId, Section | null> = {
	domain: "domain",
	ownership: "domain",
	addresses: "addresses",
	dns: "records",
	test: "inbox",
	done: null,
};

function copyFor(
	step: StepId,
	domain: string | null,
	dnsHost: string | null,
	waiting: Standing,
) {
	const name = domain ?? "your domain";
	switch (step) {
		case "domain":
			return {
				title: "Mail at your domain",
				accent: "starts with its name.",
				body: "We look up who runs its DNS and its mail today, so every step after this speaks their language.",
			};
		case "ownership":
			return {
				title: "First, show us",
				accent: "it's yours.",
				body: `One TXT record proves you control ${name}. Nothing about its website or its current mail changes.`,
			};
		case "addresses":
			return {
				title: "Addresses first,",
				accent: "so nothing bounces.",
				body: "Mail that arrives after the switch needs somewhere to land. Creating them first means nothing bounces.",
			};
		case "dns":
			return {
				title: "Then point its mail",
				accent: "at its new home.",
				body: `Change a few records${dnsHost ? ` at ${dnsHost}` : ""}. We check them every few seconds and tick each one off as it appears.`,
			};
		case "test":
			return {
				title: "One message in,",
				accent: "one message out.",
				body: "A real email each way is the only proof that counts.",
			};
		case "done":
			return waiting === "ready"
				? {
						title: "Your mail",
						accent: "now runs here.",
						body: `Every record for ${name} is in place. The Domains page shows them any time.`,
					}
				: {
						title: "Your mail is",
						accent: "almost here.",
						body:
							waiting === "sending"
								? `Mail for ${name} arrives here already. Mail out to other providers waits for Amazon SES to confirm DKIM.`
								: `Mail for ${name} keeps going where it goes today until its DNS records point here. Then it moves over by itself.`,
					};
	}
}

/**
 * The stage beside the setup: a window onto the person's own mail, filled in
 * as they work. The section the current step is about carries a highlight
 * that slides between sections.
 */
export function OnboardingStage() {
	const { step, facts, drafts } = useFlow();
	const domain = facts.domain?.name ?? parseDomain(drafts.domain) ?? null;
	const dnsHost = facts.domain?.providers.dns?.name ?? null;
	const check = useCheck(facts.domain?.id ?? null, { enabled: false });
	const waiting = standing(check.data?.ok ? check.data.data : undefined);
	const copy = copyFor(step, domain, dnsHost, waiting);
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<StageCopy id={step} {...copy} />
			<div className="mt-auto max-w-[520px] pt-6">
				<Preview />
			</div>
		</div>
	);
}

function Preview() {
	const { step, facts, drafts, live } = useFlow();
	const reduce = useReducedMotion();
	const section = SECTION_FOR[step];
	const typed = parseDomain(drafts.domain);
	const domain = facts.domain?.name ?? typed;
	// Until the domain is claimed, what the domain step has looked up so far.
	const inspect = useInspect(facts.domain ? null : typed, { enabled: false });
	const inspected = inspect.data?.ok ? inspect.data.data : null;
	const providers = facts.domain?.providers ?? inspected?.providers ?? null;
	const check = useCheck(facts.domain?.id ?? null, {
		enabled: indexOf(step) >= indexOf("dns"),
	});
	const result = check.data?.ok ? check.data.data : undefined;
	const progress = recordProgress(result);
	// The domain's records as soon as it has them, with their status once checked.
	const records = (result?.records ?? facts.domain?.records ?? []).filter(
		(record) => record.required,
	);

	const created = facts.addresses.map((address) => ({
		key: address.id,
		email: address.email,
		name: address.displayName,
	}));
	const drafted = domain
		? drafts.addresses
				.filter((draft) => draft.local)
				.map((draft, index) => ({
					key: `draft-${index}`,
					email: `${draft.local}@${domain}`,
					name: draft.name || facts.user.name,
				}))
		: [];
	const people = [...created, ...drafted].slice(0, 3);

	return (
		<Window
			className="rise"
			title={
				<span className="flex items-center gap-2">
					<Inbox className="size-3.5" />
					{domain ?? "Your mail"}
				</span>
			}
		>
			<LayoutGroup>
				<div aria-hidden className="flex flex-col gap-1 p-2 select-none">
					<PreviewSection id="domain" focus={section}>
						<div className="flex items-center gap-3">
							<span className="border-border bg-hover text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg border">
								<Globe className="size-4" />
							</span>
							<div className="min-w-0 flex-1">
								{domain ? (
									<Pop k={domain}>
										<p className="truncate text-[14px] font-semibold tracking-tight">
											{domain}
										</p>
									</Pop>
								) : (
									<Placeholder className="w-32" />
								)}
								<p className="text-muted-foreground truncate text-[12px]">
									{providers
										? dnsHostLabel(providers)
										: !domain
											? "Your domain goes here"
											: inspect.data
												? "We couldn't look up its DNS"
												: "Looking up its DNS"}
								</p>
							</div>
							{facts.domain?.active ? (
								<Badge tone="success">
									<ShieldCheck className="size-3" />
									Verified
								</Badge>
							) : facts.domain ? (
								<Badge tone="neutral">Claimed</Badge>
							) : null}
						</div>
					</PreviewSection>

					<PreviewSection id="addresses" focus={section}>
						<p className="text-muted-foreground mb-2 text-[11.5px] font-medium">
							Addresses
						</p>
						{people.length ? (
							<ul className="flex flex-col gap-2">
								<AnimatePresence initial={false} mode="popLayout">
									{people.map((person) => (
										<motion.li
											key={person.key}
											layout={!reduce}
											initial={reduce ? false : { opacity: 0, scale: 0.9 }}
											animate={{ opacity: 1, scale: 1 }}
											exit={{ opacity: 0 }}
											transition={{ duration: 0.3, ease }}
											className="flex items-center gap-2.5"
										>
											<Avatar
												name={person.name}
												seed={person.email}
												size={24}
											/>
											<span className="min-w-0 truncate font-medium">
												{person.name}
											</span>
											<span className="text-muted-foreground ml-auto truncate">
												{person.email}
											</span>
										</motion.li>
									))}
								</AnimatePresence>
							</ul>
						) : (
							<div className="flex items-center gap-2.5">
								<span className="border-border size-6 shrink-0 rounded-full border border-dashed" />
								<Placeholder className="w-40" />
							</div>
						)}
					</PreviewSection>

					<PreviewSection id="records" focus={section}>
						<div className="mb-2 flex items-center">
							<p className="text-muted-foreground text-[11.5px] font-medium">
								DNS records
							</p>
							{progress.total ? (
								<span className="text-muted-foreground ml-auto text-[11.5px] tabular-nums">
									{progress.found} of {progress.total} found
								</span>
							) : null}
						</div>
						<div className="flex flex-wrap gap-1.5">
							{records.length
								? records.map((record) => {
										const found =
											"status" in record && record.status === "verified";
										return (
											<span
												key={`${record.type}-${record.name}`}
												className={cn(
													"inline-flex h-6 items-center gap-1 rounded-md border px-1.5 font-mono text-[11px] font-medium transition-colors duration-500",
													found
														? "border-success/30 bg-success/10 text-success"
														: "border-border text-muted-foreground border-dashed",
												)}
											>
												{found ? (
													<Check className="size-3" strokeWidth={2.75} />
												) : null}
												{recordKind(record)}
											</span>
										);
									})
								: ["MX", "SPF", "DKIM", "DMARC"].map((kind) => (
										<span
											key={kind}
											className="border-border text-subtle inline-flex h-6 items-center rounded-md border border-dashed px-1.5 font-mono text-[11px]"
										>
											{kind}
										</span>
									))}
						</div>
					</PreviewSection>

					<PreviewSection id="inbox" focus={section}>
						<p className="text-muted-foreground mb-2 text-[11.5px] font-medium">
							Inbox
						</p>
						<AnimatePresence initial={false} mode="popLayout">
							{live.arrival ? (
								<motion.div
									key="arrival"
									initial={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
									animate={{ opacity: 1, y: 0 }}
									transition={{ duration: 0.45, ease }}
									className="flex items-center gap-2.5"
								>
									<span className="bg-brand size-1.5 shrink-0 rounded-full" />
									<span className="w-24 shrink-0 truncate font-semibold">
										{live.arrival.from.name || live.arrival.from.email}
									</span>
									<span className="min-w-0 truncate">
										{live.arrival.subject || "(no subject)"}
									</span>
									<span className="text-subtle ml-auto shrink-0 text-[11px]">
										now
									</span>
								</motion.div>
							) : (
								<motion.div
									key="waiting"
									exit={{ opacity: 0 }}
									className="text-subtle flex items-center gap-2.5"
								>
									<span className="border-border size-1.5 shrink-0 rounded-full border" />
									{step === "test"
										? "Waiting for your first message"
										: "Your first message lands here"}
								</motion.div>
							)}
						</AnimatePresence>
					</PreviewSection>
				</div>
			</LayoutGroup>
		</Window>
	);
}

/**
 * A part of the window. The one the current step is about is highlighted and
 * the rest step back; with no step in focus (the end), every part reads fully.
 */
function PreviewSection({
	id,
	focus,
	children,
}: {
	id: Section;
	focus: Section | null;
	children: React.ReactNode;
}) {
	const reduce = useReducedMotion();
	const active = focus === id;
	return (
		<div data-section={id} className="relative rounded-lg px-3 py-3">
			{active ? (
				<motion.div
					layoutId="preview-highlight"
					className="bg-hover ring-brand/40 absolute inset-0 rounded-lg ring-1"
					transition={
						reduce
							? { duration: 0 }
							: { type: "spring", stiffness: 380, damping: 36 }
					}
				/>
			) : null}
			<div
				className={cn(
					"relative transition-opacity duration-300",
					focus === null || active ? "opacity-100" : "opacity-60",
				)}
			>
				{children}
			</div>
		</div>
	);
}

/** New values pop in. */
function Pop({ k, children }: { k: string; children: React.ReactNode }) {
	const reduce = useReducedMotion();
	return (
		<AnimatePresence mode="popLayout" initial={false}>
			<motion.div
				key={k}
				initial={reduce ? false : { opacity: 0, scale: 0.94 }}
				animate={{ opacity: 1, scale: 1 }}
				exit={{ opacity: 0 }}
				transition={{ type: "spring", stiffness: 520, damping: 34 }}
				className="origin-left"
			>
				{children}
			</motion.div>
		</AnimatePresence>
	);
}

function Placeholder({ className }: { className?: string }) {
	return (
		<span
			className={cn(
				"border-border block h-4 rounded border border-dashed",
				className,
			)}
		/>
	);
}

function Badge({
	tone,
	children,
}: {
	tone: "success" | "neutral";
	children: React.ReactNode;
}) {
	return (
		<span
			className={cn(
				"inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium",
				tone === "success"
					? "bg-success/12 text-success"
					: "bg-active text-muted-foreground",
			)}
		>
			{children}
		</span>
	);
}

/** On narrow screens: the domain and its state, on the stage's colour. */
export function OnboardingBand() {
	const { facts, drafts } = useFlow();
	const domain = facts.domain?.name ?? parseDomain(drafts.domain);
	if (!domain) return null;
	return (
		<div className="bg-panel/70 text-foreground flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] backdrop-blur-md">
			<Globe className="text-muted-foreground size-3.5" />
			<span className="min-w-0 truncate font-medium">{domain}</span>
			{facts.domain?.active ? (
				<span className="text-success ml-auto flex items-center gap-1 text-[12px] font-medium">
					<ShieldCheck className="size-3.5" />
					Verified
				</span>
			) : null}
		</div>
	);
}

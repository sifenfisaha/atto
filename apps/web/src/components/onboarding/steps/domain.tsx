"use client";

import { cn } from "@mail/ui/lib/utils";
import { useMutation } from "@tanstack/react-query";
import {
	ArrowRight,
	Check,
	CircleAlert,
	Globe,
	Mail,
	Server,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

import { BigButton, controlClass, FormError } from "@/components/form";
import { ease, useReducedMotion } from "@/components/motion";
import { client } from "@/utils/orpc";

import { useFlow } from "../flow";
import { StepFrame } from "../frame";
import { parseDomain } from "../model";
import { useInspect } from "../queries";

/** Waits for typing to settle before asking the server about a name. */
function useSettled(value: string | null, ms = 350) {
	const [settled, setSettled] = useState(value);
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(value), ms);
		return () => window.clearTimeout(timer);
	}, [value, ms]);
	return settled;
}

export function DomainStep() {
	const { facts } = useFlow();
	return facts.domain ? <ClaimedDomain /> : <ChooseDomain />;
}

function ChooseDomain() {
	const { drafts, setDrafts, go, refresh, facts } = useFlow();
	const reduce = useReducedMotion();
	const text = drafts.domain;
	const parsed = parseDomain(text);
	const settled = useSettled(parsed);
	const inspect = useInspect(settled);
	const looking = Boolean(parsed) && (settled !== parsed || inspect.isFetching);
	const result =
		inspect.data?.ok && inspect.data.data.name === parsed
			? inspect.data.data
			: null;
	const failed = inspect.data && !inspect.data.ok ? inspect.data.message : null;
	const [touched, setTouched] = useState(false);

	const create = useMutation({
		mutationFn: (name: string) => client.domains.create({ name }),
		onSuccess: async () => {
			await refresh();
			go("ownership");
		},
	});

	const cleaned = parsed && parsed !== text.trim().toLowerCase();
	const taken = result?.availability === "taken";
	const invalid = touched && text.trim() !== "" && !parsed;

	return (
		<StepFrame
			eyebrow={`Welcome, ${facts.user.firstName}`}
			title="Which domain should your email use?"
			description="Use one you already own. It stays registered where it is; you'll only change a few of its DNS records."
			onSubmit={() => {
				setTouched(true);
				if (parsed && !taken) create.mutate(parsed);
			}}
			footer={
				<BigButton
					type="submit"
					loading={create.isPending}
					disabled={!parsed || taken}
				>
					Continue
					<ArrowRight />
				</BigButton>
			}
		>
			<div className="flex flex-col gap-2">
				<label htmlFor="domain-name" className="text-[13px] font-medium">
					Domain
				</label>
				<div className="relative">
					<Globe className="text-subtle pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
					<input
						id="domain-name"
						autoFocus
						autoComplete="url"
						autoCapitalize="none"
						spellCheck={false}
						inputMode="url"
						placeholder="acme.com"
						value={text}
						aria-invalid={invalid || taken || undefined}
						aria-describedby="domain-help"
						onBlur={() => setTouched(true)}
						onChange={(event) => {
							create.reset();
							setDrafts((current) => ({
								...current,
								domain: event.target.value,
							}));
						}}
						className={cn(controlClass, "pl-10 text-[16px]")}
					/>
				</div>
				<p
					id="domain-help"
					className="text-muted-foreground min-h-5 text-[13px]"
				>
					{invalid
						? "That doesn't look like a domain. Try something like acme.com."
						: cleaned
							? `We'll use ${parsed}.`
							: "Without https:// or www."}
				</p>
			</div>

			<div aria-live="polite">
				<AnimatePresence initial={false}>
					{parsed ? (
						<motion.div
							key="facts"
							initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
							animate={{ opacity: 1, height: "auto" }}
							exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
							transition={{ duration: 0.26, ease }}
							className="overflow-hidden"
						>
							<ul className="border-border bg-panel divide-border divide-y rounded-xl border">
								<Fact
									icon={<Server />}
									loading={looking && !result}
									label="DNS host"
									value={
										result
											? result.providers.dns
												? `DNS at ${result.providers.dns.name}`
												: result.providers.nameservers.length
													? `DNS at ${result.providers.nameservers[0]}`
													: "We couldn't find its DNS servers"
											: null
									}
									detail={
										result &&
										!result.providers.dns &&
										result.providers.nameservers.length
											? "We don't have a guide for this host, so you'll get the records to add by hand."
											: null
									}
								/>
								<Fact
									icon={<Mail />}
									loading={looking && !result}
									label="Mail today"
									value={
										result
											? result.providers.mail
												? result.providers.mail.here
													? "Mail already runs here"
													: `Mail is at ${result.providers.mail.name} today`
												: result.providers.mx.length
													? `Mail goes to ${result.providers.mx[0]}`
													: "No mail set up yet"
											: null
									}
									detail={
										result?.providers.mail && !result.providers.mail.here
											? "You'll move it without losing a message: addresses first, then the switch."
											: null
									}
								/>
								<Fact
									icon={taken ? <CircleAlert /> : <Check strokeWidth={2.5} />}
									tone={taken ? "danger" : result ? "success" : "neutral"}
									loading={looking && !result}
									label="Availability"
									value={
										result
											? result.availability === "taken"
												? "Already running on Atto in another workspace"
												: result.availability === "yours"
													? "Already in your workspace"
													: "Available"
											: failed
												? "We couldn't look it up right now"
												: null
									}
									detail={
										taken
											? "If it's yours, contact support and we'll sort it out."
											: null
									}
								/>
							</ul>
						</motion.div>
					) : null}
				</AnimatePresence>
			</div>

			<FormError>{create.error ? create.error.message : null}</FormError>
		</StepFrame>
	);
}

function Fact({
	icon,
	label,
	value,
	detail,
	loading,
	tone = "neutral",
}: {
	icon: React.ReactNode;
	label: string;
	value: string | null;
	detail?: string | null;
	loading: boolean;
	tone?: "neutral" | "success" | "danger";
}) {
	const reduce = useReducedMotion();
	return (
		<li className="flex items-start gap-3 px-4 py-3">
			<span
				className={cn(
					"mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg [&_svg]:size-3.5",
					tone === "success"
						? "bg-success/12 text-success"
						: tone === "danger"
							? "bg-destructive/12 text-destructive"
							: "bg-hover text-muted-foreground",
				)}
			>
				{icon}
			</span>
			<div className="min-w-0 flex-1">
				<p className="text-muted-foreground text-[12px]">{label}</p>
				<AnimatePresence mode="wait" initial={false}>
					{loading || !value ? (
						<motion.span
							key="loading"
							exit={{ opacity: 0 }}
							className="bg-active mt-1.5 block h-3.5 w-44 animate-pulse rounded"
						/>
					) : (
						<motion.p
							key={value}
							initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{ duration: 0.25, ease }}
							className="text-[14px] font-medium"
						>
							{value}
						</motion.p>
					)}
				</AnimatePresence>
				{detail && !loading ? (
					<p className="text-muted-foreground mt-0.5 text-[13px]">{detail}</p>
				) : null}
			</div>
		</li>
	);
}

/** Coming back to the first step after the domain is claimed. */
function ClaimedDomain() {
	const { facts, go, refresh, setDrafts } = useFlow();
	const domain = facts.domain;
	const remove = useMutation({
		mutationFn: (id: string) => client.domains.remove({ id }),
		onSuccess: async () => {
			setDrafts((current) => ({ ...current, domain: "" }));
			const search = new URLSearchParams(window.location.search);
			search.delete("domain");
			search.set("step", "domain");
			window.history.replaceState(null, "", `?${search}`);
			await refresh();
		},
	});
	if (!domain) return null;
	return (
		<StepFrame
			eyebrow={`Welcome, ${facts.user.firstName}`}
			title="Which domain should your email use?"
			description="You've claimed this one. Carry on where you left off."
			onSubmit={() => go(domain.active ? "addresses" : "ownership")}
			footer={
				<BigButton type="submit">
					Continue
					<ArrowRight />
				</BigButton>
			}
		>
			<div className="border-border bg-panel flex items-center gap-3 rounded-xl border px-4 py-3.5">
				<span className="bg-hover text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
					<Globe className="size-4" />
				</span>
				<div className="min-w-0 flex-1">
					<p className="truncate text-[15px] font-medium">{domain.name}</p>
					<p className="text-muted-foreground truncate text-[13px]">
						{domain.providers.dns
							? `DNS at ${domain.providers.dns.name}`
							: "DNS host not recognised"}
						{domain.providers.mail && !domain.providers.mail.here
							? ` · Mail at ${domain.providers.mail.name}`
							: ""}
					</p>
				</div>
				<span className="bg-success/12 text-success inline-flex h-6 items-center gap-1 rounded-md px-2 text-[12px] font-medium">
					<Check className="size-3" strokeWidth={2.75} />
					{domain.active ? "Verified" : "Claimed"}
				</span>
			</div>
			{domain.active ? null : (
				<p className="text-muted-foreground text-[13.5px]">
					Picked the wrong one?{" "}
					<button
						type="button"
						disabled={remove.isPending}
						onClick={() => remove.mutate(domain.id)}
						className="focus-ring text-foreground rounded font-medium underline-offset-2 hover:underline disabled:opacity-50"
					>
						Use a different domain
					</button>
				</p>
			)}
			<FormError>{remove.error ? remove.error.message : null}</FormError>
		</StepFrame>
	);
}

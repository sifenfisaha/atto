"use client";

import { ArrowRight, ArrowUpRight, CircleAlert, RotateCw } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useEffectEvent, useState } from "react";

import { RecordList, recordRows } from "@/components/dns-records";
import { BigButton } from "@/components/form";
import { ease, useReducedMotion } from "@/components/motion";
import { unbroken } from "@/lib/format";
import { AutoSetupCard, autoHost } from "../auto-setup";
import { useFlow } from "../flow";
import { Note, StepFrame } from "../frame";

import type { Providers } from "../model";
import { useAutoSetup, useCheckNow, useVerify } from "../queries";

const ADVANCE_MS = 1600;

export function OwnershipStep() {
	const { facts, go, back, refresh } = useFlow();
	const domain = facts.domain;
	const [provenAtOpen] = useState(Boolean(domain?.active));
	const verify = useVerify(domain?.id ?? "", Boolean(domain && !domain.active));
	const autoSetup = useAutoSetup(domain && !domain.active ? domain : null);
	const verifyNow = useCheckNow("verify", domain?.id ?? "");
	const setup = autoSetup.data?.ok ? autoSetup.data.data : null;
	const auto = autoHost(setup);
	const result = verify.data;
	const verifiedNow = Boolean(result?.ok && result.data.verified);
	const proven = Boolean(domain?.active) || verifiedNow;

	// Proven while watching: celebrate briefly, then move on by itself.
	const reload = useEffectEvent(() => void refresh());
	const advance = useEffectEvent(() => go("addresses"));
	useEffect(() => {
		if (!verifiedNow || provenAtOpen) return;
		reload();
		const timer = window.setTimeout(advance, ADVANCE_MS);
		return () => window.clearTimeout(timer);
	}, [verifiedNow, provenAtOpen]);

	if (!domain) return null;
	const conflict = result && !result.ok && result.code === "CONFLICT";

	return (
		<StepFrame
			title={
				proven
					? `${unbroken(domain.name)} is yours`
					: `Prove you own ${unbroken(domain.name)}`
			}
			description={
				proven
					? "Ownership is confirmed. Next, the addresses mail will arrive at."
					: auto
						? `One TXT record proves it. ${auto} can add it for you, or you can add it yourself. We'll notice it on our own either way.`
						: "Add this TXT record where you manage the domain's DNS. We'll notice it on our own; you don't need to come back and press anything."
			}
			onBack={back}
			onSubmit={() => (proven ? go("addresses") : void verify.refetch())}
			footer={
				proven ? (
					<BigButton type="submit" autoFocus={provenAtOpen}>
						Continue
						<ArrowRight />
					</BigButton>
				) : (
					<BigButton
						type="submit"
						tone="secondary"
						loading={verify.isFetching}
						disabled={Boolean(conflict)}
					>
						<RotateCw />
						Check now
					</BigButton>
				)
			}
		>
			{proven ? (
				<Proven name={domain.name} animate={!provenAtOpen} />
			) : (
				<>
					{setup ? (
						<AutoSetupCard
							setup={setup}
							step="ownership"
							domain={domain}
							onApplied={verifyNow}
						/>
					) : null}
					<div>
						{auto ? (
							<h2 className="mb-2.5 text-[13px] font-medium">
								Or add it yourself
							</h2>
						) : null}
						<RecordList
							records={recordRows(
								[
									{
										...domain.verification,
										priority: null,
										purpose: "Proves ownership",
									},
								],
								domain.providers.dns?.apex,
							)}
						/>
					</div>
					<ProviderHelp
						providers={domain.providers}
						name={domain.name}
						what="this TXT record"
					/>
					{conflict ? (
						<Note
							tone="warning"
							icon={<CircleAlert />}
							title="This domain is taken"
						>
							{result.message}
						</Note>
					) : (
						<Watching
							updatedAt={verify.dataUpdatedAt}
							checking={verify.isFetching}
							error={result && !result.ok ? result.message : null}
						/>
					)}
				</>
			)}
		</StepFrame>
	);
}

/** Where to add records, in the DNS host's own words when we know it. */
export function ProviderHelp({
	providers,
	name,
	what,
	tips = false,
}: {
	providers: Providers;
	name: string;
	what: string;
	/** Include the host's own tips, which are about the mail records. */
	tips?: boolean;
}) {
	const dns = providers.dns;
	const shown = tips ? (dns?.tips ?? []) : [];
	return (
		<Note title={dns ? `Your DNS is at ${dns.name}` : "Where your DNS lives"}>
			{dns ? (
				<>
					<p>
						Open the DNS records for {name} there and add {what}.
					</p>
					{shown.length ? (
						<ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4">
							{shown.map((tip) => (
								<li key={tip}>{tip}</li>
							))}
						</ul>
					) : null}
					{dns.dnsUrl ? (
						<a
							href={dns.dnsUrl}
							target="_blank"
							rel="noreferrer"
							className="focus-ring text-foreground mt-2.5 inline-flex items-center gap-1 rounded font-medium hover:underline"
						>
							Open {dns.name} DNS
							<ArrowUpRight className="size-3.5" />
						</a>
					) : null}
				</>
			) : (
				<p>
					Sign in where you manage DNS for {name}. That's usually where you
					bought the domain
					{providers.nameservers[0]
						? `; its nameservers are at ${providers.nameservers[0]}`
						: ""}
					. Add {what} there.
				</p>
			)}
		</Note>
	);
}

/** The quiet "we're on it" line under a record that is being watched for. */
export function Watching({
	updatedAt,
	checking,
	error,
	every = 8,
	label = "Watching for the record",
}: {
	updatedAt: number;
	checking: boolean;
	error: string | null;
	every?: number;
	label?: string;
}) {
	const reduce = useReducedMotion();
	return (
		<div
			role="status"
			className="text-muted-foreground flex items-center gap-3 px-1 text-[13.5px]"
		>
			<svg
				viewBox="0 0 20 20"
				className="size-5 shrink-0 -rotate-90"
				aria-hidden
			>
				<circle
					cx="10"
					cy="10"
					r="8"
					className="stroke-active"
					strokeWidth="2"
					fill="none"
				/>
				{reduce ? null : (
					<motion.circle
						key={updatedAt}
						cx="10"
						cy="10"
						r="8"
						fill="none"
						strokeWidth="2"
						strokeLinecap="round"
						className="stroke-brand"
						initial={{ pathLength: 1 }}
						animate={{ pathLength: checking ? 1 : 0 }}
						transition={{ duration: checking ? 0.2 : every, ease: "linear" }}
					/>
				)}
			</svg>
			<span>
				{error
					? `The last check failed (${error}). Trying again shortly.`
					: checking
						? "Checking DNS now…"
						: `${label}. DNS changes can take a few minutes to show.`}
			</span>
		</div>
	);
}

/** A circle and a tick that draw themselves. */
export function DrawnCheck({
	animate,
	className = "size-14",
}: {
	animate: boolean;
	className?: string;
}) {
	const reduce = useReducedMotion();
	const play = animate && !reduce;
	return (
		<motion.svg
			viewBox="0 0 64 64"
			className={`text-success shrink-0 ${className}`}
			aria-hidden
			initial={play ? { scale: 0.6, opacity: 0 } : false}
			animate={{ scale: 1, opacity: 1 }}
			transition={{ type: "spring", stiffness: 300, damping: 18 }}
		>
			<circle cx="32" cy="32" r="30" className="fill-success/12" />
			<motion.circle
				cx="32"
				cy="32"
				r="30"
				fill="none"
				stroke="currentColor"
				strokeWidth="2.5"
				initial={play ? { pathLength: 0 } : false}
				animate={{ pathLength: 1 }}
				transition={{ duration: 0.6, ease, delay: 0.1 }}
			/>
			<motion.path
				d="M20 33.5 28.5 42 45 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="4"
				strokeLinecap="round"
				strokeLinejoin="round"
				initial={play ? { pathLength: 0 } : false}
				animate={{ pathLength: 1 }}
				transition={{ duration: 0.4, ease, delay: 0.55 }}
			/>
		</motion.svg>
	);
}

function Proven({ name, animate }: { name: string; animate: boolean }) {
	return (
		<div className="border-success/30 bg-success/[0.05] flex items-center gap-4 rounded-xl border px-5 py-4">
			<DrawnCheck animate={animate} className="size-12" />
			<div>
				<p className="text-[15px] font-medium">Ownership confirmed</p>
				<p className="text-muted-foreground text-[13.5px]">
					{animate
						? "Taking you to addresses…"
						: `${name} is linked to your workspace.`}
				</p>
			</div>
		</div>
	);
}

"use client";

import type { AutoSetup } from "@mail/api/auto-setup";
import { ArrowRight, Check, CircleAlert, Plug } from "lucide-react";

import { bigButtonClass } from "@/components/form";

import { CloudflareSetup } from "./cloudflare-setup";
import { type ConnectReturn, useFlow } from "./flow";
import { Note } from "./frame";
import type { DomainItem } from "./model";
import {
	BY_HAND,
	Fastest,
	focusOnArrival,
	SetupCard,
	type Step,
} from "./setup-card";

/** The DNS host that can set the records itself, when there is one. */
export const autoHost = (setup: AutoSetup | null) =>
	setup?.kind === "connect"
		? setup.provider
		: setup?.kind === "cloudflare-key"
			? "Cloudflare"
			: null;

/**
 * The fastest way to set a step's records: the DNS host's own approval page,
 * or Cloudflare with an API token pasted once. Nothing renders for a host
 * that offers neither.
 */
export function AutoSetupCard({
	setup,
	step,
	domain,
	settled = false,
	onApplied,
}: {
	setup: AutoSetup;
	step: Step;
	domain: DomainItem;
	/** The step's check already finds every record, so there's nothing to offer. */
	settled?: boolean;
	/** Runs when the host has taken the changes, to check DNS at once. */
	onApplied: () => void;
}) {
	if (setup.kind === "manual") return null;
	if (setup.kind === "cloudflare-key")
		return (
			<CloudflareSetup
				keyUrl={setup.keyUrl}
				step={step}
				domain={domain}
				settled={settled}
				onApplied={onApplied}
			/>
		);
	return settled ? null : <ConnectCard setup={setup} step={step} />;
}

const CONNECT: Record<
	Step,
	{
		pitch: (provider: string) => string;
		returned: (provider: string) => { title: string; text: string };
	}
> = {
	ownership: {
		pitch: (provider) =>
			`${provider} shows you the record on its own page and adds it when you approve. Then it sends you back here.`,
		returned: (provider) => ({
			title: `${provider} has the record`,
			text: "We're looking for it in DNS now. This page moves on by itself once it shows, usually within a minute.",
		}),
	},
	dns: {
		pitch: (provider) =>
			`${provider} lists every record on its own page and adds them when you approve. Then it sends you back here.`,
		returned: (provider) => ({
			title: `${provider} has the records`,
			text: "We're checking DNS now and tick each record off below as it shows, usually within a minute.",
		}),
	},
};

/** Domain Connect: one click to the DNS host's own page, and back. */
function ConnectCard({
	setup,
	step,
}: {
	setup: Extract<AutoSetup, { kind: "connect" }>;
	step: Step;
}) {
	const { connectReturn } = useFlow();
	const applied = connectReturn !== null && connectReturn.error === null;
	return (
		<SetupCard
			step={step}
			icon={<Plug />}
			title={`Set up in ${setup.provider}`}
			aside={connectReturn ? null : <Fastest />}
		>
			<div className="flex flex-col items-start gap-3.5">
				{connectReturn ? (
					<Returned
						result={connectReturn}
						provider={setup.provider}
						step={step}
					/>
				) : (
					<p className="text-muted-foreground">
						{CONNECT[step].pitch(setup.provider)}
					</p>
				)}
				<a
					href={setup.url}
					className={bigButtonClass(applied ? "secondary" : "primary", "h-10")}
				>
					{applied
						? `Open ${setup.provider} again`
						: connectReturn
							? "Try again"
							: `Set up in ${setup.provider}`}
					<ArrowRight />
				</a>
			</div>
		</SetupCard>
	);
}

/** What the DNS host's page did, said where the customer lands. */
function Returned({
	result,
	provider,
	step,
}: {
	result: ConnectReturn;
	provider: string;
	step: Step;
}) {
	if (result.error === null) {
		const { title, text } = CONNECT[step].returned(provider);
		return (
			<div
				ref={focusOnArrival}
				tabIndex={-1}
				role="status"
				className="w-full scroll-my-6 outline-none"
			>
				<Note tone="success" icon={<Check />} title={title}>
					{text}
				</Note>
			</div>
		);
	}
	// Only a refusal says for certain that nothing changed.
	const declined = result.error === "access_denied";
	return (
		<div
			ref={focusOnArrival}
			tabIndex={-1}
			role="alert"
			className="w-full scroll-my-6 outline-none"
		>
			<Note
				tone="warning"
				icon={<CircleAlert />}
				title={
					declined
						? `Nothing changed at ${provider}`
						: `${provider} sent back an error`
				}
			>
				{declined ? (
					`You left ${provider}'s page without approving. Try again, or ${BY_HAND[step]}.`
				) : (
					<>
						It gave the reason as{" "}
						<span className="text-foreground font-mono text-[12.5px] break-all">
							{result.error.slice(0, 80)}
						</span>
						. Try again, or {BY_HAND[step]}.
					</>
				)}
			</Note>
		</div>
	);
}

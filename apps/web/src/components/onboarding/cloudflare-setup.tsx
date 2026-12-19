"use client";

import type { ZoneChange } from "@mail/api/auto-setup";
import { cn } from "@mail/ui/lib/utils";
import {
	ArrowRight,
	ArrowUpRight,
	Check,
	CircleAlert,
	Cloud,
	Lock,
	RotateCw,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { type Apex, hostAs } from "@/components/dns-records";
import { BigButton, bigButtonClass, TextField } from "@/components/form";
import { ease, useReducedMotion } from "@/components/motion";
import { Spinner } from "@/components/ui";
import { unbroken } from "@/lib/format";

import { Note, Num } from "./frame";
import {
	type Applied,
	changeCount,
	changeKey,
	type KeyFlow,
	type Planned,
	PROBLEM_NEXT,
	type Problem,
	parseKey,
	useKeyFlow,
} from "./key-flow";
import type { DomainItem } from "./model";
import {
	BY_HAND,
	count,
	Fastest,
	focusOnArrival,
	Out,
	SetupCard,
	type Step,
} from "./setup-card";
import { DrawnCheck } from "./steps/ownership";
import { ZoneReview } from "./zone-review";

const TOKENS_URL = "https://dash.cloudflare.com/profile/api-tokens";
// Cloudflare's deep link: it asks which account and domain.
const EMAIL_ROUTING_URL =
	"https://dash.cloudflare.com/?to=/:account/:zone/email/routing";

/** What differs between the step with one record and the step with many. */
const COPY: Record<Step, { pitch: string; taken: string; watching: string }> = {
	ownership: {
		pitch:
			"We add the record to your Cloudflare zone for you. You make an API token on Cloudflare, paste it here once, and approve the change before anything happens.",
		taken: "Cloudflare has the record.",
		watching:
			"We're looking for it in DNS now. This page moves on by itself once it shows, usually within a minute.",
	},
	dns: {
		pitch:
			"We read your Cloudflare zone and show you every record we would remove or add. Nothing changes until you approve. You make an API token on Cloudflare and paste it here once.",
		taken: "Cloudflare has taken the changes.",
		watching:
			"We're checking DNS now and tick each record off below as it shows, usually within a minute.",
	},
};

const PROBLEMS: Record<
	Problem,
	(context: {
		name: string;
		/** It stopped while applying, so some changes may be made. */
		midway: boolean;
		/** What the server or Cloudflare said. */
		message: string;
	}) => { title: string; text: string }
> = {
	"key-invalid": () => ({
		title: "Cloudflare didn't accept that token",
		text: "It may have been cut short when it was copied, or it has expired or been deleted. Nothing was changed. Paste it again, or create a new one.",
	}),
	"zone-missing": ({ name }) => ({
		title: `That token can't see ${unbroken(name)}`,
		text: "The token works, but the zone that holds this domain isn't among the ones it covers, or the domain is in a different Cloudflare account. Nothing was changed. Create a token that covers it and paste that one.",
	}),
	"dns-permission": () => ({
		title: "That token can't edit DNS records",
		text: "It can see the zone but isn't allowed to change its DNS. Nothing was changed. The link below opens a new token with the right permission already set.",
	}),
	// Two causes with different advice, and the server's message has the right one.
	"email-routing-permission": ({ message }) => ({
		title: "Cloudflare Email Routing is in the way",
		text: unbroken(message),
	}),
	cloudflare: ({ midway }) => ({
		title: "Cloudflare answered with an error",
		text: midway
			? "Some changes may already be made. Check again to see what's left."
			: "Nothing was changed. This is often brief, so try again in a moment.",
	}),
	request: ({ midway }) => ({
		title: "We couldn't finish that",
		text: midway
			? "The request stopped before we heard back from Cloudflare, so some changes may already be made. Check again to see what's left."
			: "The request didn't reach Cloudflare, so nothing was changed. Check your connection and try again.",
	}),
};

function titleFor(state: KeyFlow, name: string) {
	switch (state.at) {
		case "idle":
		case "key":
			return "Set up in Cloudflare";
		case "checking":
			return "Reading your zone in Cloudflare";
		case "review": {
			const changes = changeCount(state.preview);
			return changes
				? `Review ${count(changes, "change")}`
				: "Nothing to change";
		}
		case "applying":
			return `Applying ${count(changeCount(state.preview), "change")}`;
		case "done": {
			const { applied, failed } = state.applied;
			if (failed.length)
				return `${applied} of ${count(applied + failed.length, "change")} made`;
			return applied ? `${count(applied, "change")} made` : "Nothing to change";
		}
		case "problem":
			return PROBLEMS[state.problem]({
				name,
				midway: state.during === "applying",
				message: state.message,
			}).title;
	}
}

/** What a screen reader hears beside the title as the card moves on. */
function statusFor(state: KeyFlow) {
	switch (state.at) {
		case "checking":
			return "Nothing changes yet.";
		case "review": {
			const { changes } = state.preview.plan;
			const removed = changes.filter((change) => change.op === "remove").length;
			const added = changes.length - removed;
			if (!changeCount(state.preview)) return "Cloudflare already matches.";
			const parts = [
				state.preview.emailRouting ? "Email Routing to turn off" : null,
				removed ? `${count(removed, "record")} to remove` : null,
				added ? `${count(added, "record")} to add` : null,
			].filter(Boolean);
			return `${parts.join(", ")}. Nothing has changed yet.`;
		}
		case "applying":
			return "Making the changes in Cloudflare.";
		case "done":
			return "Cloudflare has answered.";
		default:
			return "";
	}
}

/**
 * Setting a step's records in Cloudflare with an API token pasted once: make
 * the token, see what would change, approve it. `key-flow.ts` holds the
 * states; this shows each one.
 */
export function CloudflareSetup({
	keyUrl,
	step,
	domain,
	settled,
	onApplied,
}: {
	keyUrl: string;
	step: Step;
	domain: DomainItem;
	/** The step's check already finds every record. */
	settled: boolean;
	onApplied: () => void;
}) {
	const reduce = useReducedMotion();
	const flow = useKeyFlow({
		domainId: domain.id,
		// The ownership step's token sets the mail records two steps later.
		keep: step === "ownership",
		onApplied,
	});
	const { state } = flow;
	// The title takes focus when the card moves on, never when it first shows.
	const [shown, setShown] = useState(state.at);
	const [moved, setMoved] = useState(false);
	if (shown !== state.at) {
		setShown(state.at);
		setMoved(true);
	}
	// With every record found there is nothing left to offer.
	if (settled && state.at === "idle") return null;

	const apex = domain.providers.dns?.apex;
	const view = () => {
		switch (state.at) {
			case "idle":
				return <Idle keyUrl={keyUrl} step={step} flow={flow} />;
			case "key":
				return <Paste keyUrl={keyUrl} name={domain.name} flow={flow} />;
			case "checking":
				return <Reading onCancel={flow.close} />;
			case "review":
			case "applying":
				return (
					<Review
						preview={state.preview}
						applying={state.at === "applying"}
						step={step}
						name={domain.name}
						apex={apex}
						flow={flow}
					/>
				);
			case "done":
				return (
					<Done
						applied={state.applied}
						step={step}
						name={domain.name}
						apex={apex}
						flow={flow}
					/>
				);
			case "problem":
				return (
					<Stopped
						state={state}
						keyUrl={keyUrl}
						step={step}
						name={domain.name}
						flow={flow}
					/>
				);
		}
	};

	return (
		<SetupCard
			step={step}
			icon={<Cloud />}
			title={titleFor(state, domain.name)}
			titleKey={state.at}
			// Making a token, the paste field takes focus instead.
			focusTitle={moved && state.at !== "key"}
			aside={state.at === "idle" ? <Fastest /> : flow.busy ? <Spinner /> : null}
		>
			<p role="status" className="sr-only">
				{statusFor(state)}
			</p>
			<AnimatePresence mode="wait" initial={false}>
				<motion.div
					// Applying keeps the review on screen, so the two share a key.
					key={state.at === "applying" ? "review" : state.at}
					initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
					animate={{
						opacity: 1,
						y: 0,
						transition: { duration: 0.28, ease },
					}}
					exit={{ opacity: 0, transition: { duration: 0.1 } }}
				>
					{view()}
				</motion.div>
			</AnimatePresence>
		</SetupCard>
	);
}

type Flow = ReturnType<typeof useKeyFlow>;

function Idle({
	keyUrl,
	step,
	flow,
}: {
	keyUrl: string;
	step: Step;
	flow: Flow;
}) {
	const [start, setStart] = useState<HTMLButtonElement | null>(null);
	return (
		<div className="flex flex-col items-start gap-3.5">
			<p className="text-muted-foreground">
				{flow.hasKey
					? "We still have the token you pasted, so there's nothing more to copy. You see every change before we make it."
					: COPY[step].pitch}
			</p>
			<div className="flex flex-wrap items-center gap-2">
				{flow.hasKey ? (
					<BigButton ref={setStart} className="h-10" onClick={flow.start}>
						Review the changes
						<ArrowRight />
					</BigButton>
				) : (
					<TokenPage keyUrl={keyUrl} onOpen={flow.start} tone="primary">
						Set up in Cloudflare
					</TokenPage>
				)}
				{flow.hasKey ? (
					<BigButton
						tone="ghost"
						className="h-10"
						onClick={() => {
							flow.forgetKey();
							// This button goes with the token; keep focus in the card.
							start?.focus();
						}}
					>
						Forget the token
					</BigButton>
				) : null}
			</div>
		</div>
	);
}

/** The token as Cloudflare lists it, breaking only when it can't fit. */
const TokenName = ({ name }: { name: string }) => (
	<span className="text-foreground [overflow-wrap:anywhere]">
		Atto&nbsp;·&nbsp;{unbroken(name)}
	</span>
);

/**
 * Cloudflare's token page, opened in a new tab by a real link so no popup
 * blocker stands in the way. The click also moves the card on to the paste.
 */
function TokenPage({
	keyUrl,
	onOpen,
	tone,
	children,
}: {
	keyUrl: string;
	onOpen: () => void;
	tone: "primary" | "secondary" | "ghost";
	children: React.ReactNode;
}) {
	return (
		<a
			href={keyUrl}
			target="_blank"
			rel="noreferrer"
			onClick={onOpen}
			className={bigButtonClass(tone, "h-10")}
		>
			{children}
			<ArrowUpRight />
			<span className="sr-only">(opens in a new tab)</span>
		</a>
	);
}

/** A label as it reads on Cloudflare's own page. */
const Ui = ({ children }: { children: React.ReactNode }) => (
	<span className="text-foreground font-medium">{children}</span>
);

const Instruction = ({
	n,
	children,
}: {
	n: number;
	children: React.ReactNode;
}) => (
	<li className="flex gap-3">
		<Num n={n} />
		<p className="min-w-0 flex-1 pt-0.5">{children}</p>
	</li>
);

/** Where the token is made and pasted, in the words Cloudflare's page uses. */
function Paste({
	keyUrl,
	name,
	flow,
}: {
	keyUrl: string;
	name: string;
	flow: Flow;
}) {
	return (
		<div className="flex flex-col gap-4">
			<p className="font-medium">
				Cloudflare's token page opened in a new tab. There:
			</p>
			<ol className="flex flex-col gap-3">
				<Instruction n={1}>
					Under <Ui>Zone Resources</Ui>, make sure it includes{" "}
					<span className="text-foreground font-medium">{unbroken(name)}</span>{" "}
					or the zone it's in. Everything else is filled in.
				</Instruction>
				<Instruction n={2}>
					Select <Ui>Continue to summary</Ui>, then <Ui>Create Token</Ui>.
				</Instruction>
				<Instruction n={3}>
					Select <Ui>Copy</Ui>, come back to this tab and paste it below.
				</Instruction>
			</ol>
			<TokenField
				focus
				onSubmit={flow.check}
				onCancel={flow.close}
				reopen={
					<TokenPage keyUrl={keyUrl} onOpen={() => {}} tone="ghost">
						Open Cloudflare's page again
					</TokenPage>
				}
			/>
		</div>
	);
}

/**
 * The paste field. A pasted token goes straight to Cloudflare for checking;
 * a typed one waits for Enter or the button. The field sits inside the
 * step's form, so Enter is handled here instead of submitting the step.
 */
function TokenField({
	focus = false,
	onSubmit,
	onCancel,
	reopen,
}: {
	/** Take focus on arrival, ready for the paste when the customer comes back. */
	focus?: boolean;
	onSubmit: (token: string) => void;
	onCancel: () => void;
	reopen?: React.ReactNode;
}) {
	const [value, setValue] = useState("");
	const [refused, setRefused] = useState(false);
	const submit = () => {
		const key = parseKey(value);
		if (key) onSubmit(key);
		else setRefused(true);
	};
	return (
		<div className="flex flex-col gap-3">
			<TextField
				ref={focus ? focusOnArrival : undefined}
				label="Cloudflare API token"
				value={value}
				placeholder="Paste the token"
				className="font-mono text-[13.5px]"
				autoComplete="off"
				autoCorrect="off"
				autoCapitalize="none"
				spellCheck={false}
				data-1p-ignore
				data-lpignore="true"
				data-bwignore
				error={
					refused
						? "That doesn't look like a Cloudflare API token. Copy it again from Cloudflare's page. It's one long run of letters and digits."
						: null
				}
				hint={
					<span className="flex gap-1.5">
						<Lock className="mt-[3px] size-3 shrink-0" aria-hidden />
						<span>
							It can edit DNS records and zone settings, the second so we can
							turn Email Routing off. We use it for these changes and don't
							store it.
						</span>
					</span>
				}
				onChange={(event) => {
					setValue(event.target.value);
					setRefused(false);
				}}
				onPaste={(event) => {
					const key = parseKey(event.clipboardData.getData("text"));
					if (!key) return;
					event.preventDefault();
					setValue(key);
					onSubmit(key);
				}}
				onKeyDown={(event) => {
					if (event.key !== "Enter") return;
					event.preventDefault();
					submit();
				}}
			/>
			<div className="flex flex-wrap items-center gap-2">
				<BigButton tone="secondary" className="h-10" onClick={submit}>
					Check the token
				</BigButton>
				{reopen}
				<BigButton tone="ghost" className="h-10" onClick={onCancel}>
					Cancel
				</BigButton>
			</div>
		</div>
	);
}

/** While the zone is read: the outline of the review that's coming. */
function Reading({ onCancel }: { onCancel: () => void }) {
	return (
		<div className="flex flex-col items-start gap-3.5">
			<div aria-hidden className="flex w-full flex-col gap-3 py-1">
				<p className="text-muted-foreground">Nothing changes yet.</p>
				{["w-3/5", "w-4/5", "w-2/5"].map((width) => (
					<span
						key={width}
						className={cn(
							"bg-active block h-3.5 rounded motion-safe:animate-pulse",
							width,
						)}
					/>
				))}
			</div>
			<BigButton tone="ghost" className="h-10" onClick={onCancel}>
				Cancel
			</BigButton>
		</div>
	);
}

function Review({
	preview,
	applying,
	step,
	name,
	apex,
	flow,
}: {
	preview: Planned;
	applying: boolean;
	step: Step;
	name: string;
	apex: Apex | undefined;
	flow: Flow;
}) {
	const total = changeCount(preview);
	const { unchanged } = preview.plan;
	if (total === 0)
		return (
			<div className="flex flex-col items-start gap-3.5">
				<Note
					tone="success"
					icon={<Check />}
					title={`${unbroken(preview.zone)} already has ${unchanged.length === 1 ? "the record" : `all ${unchanged.length} records`}`}
					className="w-full"
				>
					Each one is in Cloudflare exactly as it should be, so there is nothing
					for us to do. If the check on this page still says it's waiting, DNS
					is catching up. That can take a few minutes.
				</Note>
				<TokenAfter step={step} name={name} held={flow.hasKey} />
				<BigButton tone="secondary" className="h-10" onClick={flow.close}>
					Close
				</BigButton>
			</div>
		);

	return (
		<div className="flex flex-col gap-4">
			<p className="text-muted-foreground">
				In the Cloudflare zone{" "}
				<span className="text-foreground font-medium">
					{unbroken(preview.zone)}
				</span>
				. {applying ? "Making the changes now." : "Nothing has changed yet."}
			</p>
			<div
				aria-busy={applying || undefined}
				className={cn(
					"flex flex-col gap-4 transition-opacity duration-300",
					applying && "opacity-55",
				)}
			>
				<ZoneReview preview={preview} apex={apex} />
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<BigButton className="h-10" loading={applying} onClick={flow.apply}>
					Apply {count(total, "change")}
				</BigButton>
				<BigButton
					tone="ghost"
					className="h-10"
					disabled={applying}
					onClick={flow.close}
				>
					Cancel
				</BigButton>
			</div>
			<p className="text-muted-foreground flex gap-1.5 text-[12.5px]">
				<Lock className="mt-[3px] size-3 shrink-0" aria-hidden />
				Applying uses your token for these changes and nothing else. We never
				store it.
			</p>
		</div>
	);
}

/** A change as one line, for the list of those Cloudflare turned down. */
const describe = (change: ZoneChange, apex: Apex | undefined) =>
	change.op === "remove"
		? `Remove ${change.record.type} ${change.record.content}`
		: `Add ${change.record.type} ${hostAs(change.record.host, apex) || "at the root"}`;

function Done({
	applied,
	step,
	name,
	apex,
	flow,
}: {
	applied: Applied;
	step: Step;
	name: string;
	apex: Apex | undefined;
	flow: Flow;
}) {
	const { failed } = applied;
	return (
		<div className="flex flex-col items-start gap-3.5">
			{applied.applied || !failed.length ? (
				<div className="flex items-center gap-3.5">
					<DrawnCheck animate className="size-10" />
					<p className="text-muted-foreground min-w-0">
						<span className="text-foreground font-medium">
							{applied.applied
								? COPY[step].taken
								: "Cloudflare already matched."}
						</span>{" "}
						{COPY[step].watching}
					</p>
				</div>
			) : null}

			{failed.length ? (
				<Note
					tone="warning"
					icon={<CircleAlert />}
					title={`Cloudflare turned down ${count(failed.length, "change")}`}
					className="w-full"
				>
					<ul className="mt-1.5 flex flex-col gap-2">
						{failed.map(({ change, message }) => (
							<li key={changeKey(change)}>
								<span className="text-foreground font-mono text-[12.5px] break-all">
									{describe(change, apex)}
								</span>
								<br />
								{message}
							</li>
						))}
					</ul>
					<p className="mt-2.5">
						{applied.applied ? "Everything else went through. " : null}
						Check what's left to try again, or {BY_HAND[step]}.
					</p>
					<BigButton
						tone="secondary"
						className="mt-3 h-9 text-[13.5px]"
						onClick={() => flow.check()}
					>
						<RotateCw />
						Check what's left
					</BigButton>
				</Note>
			) : null}

			<TokenAfter step={step} name={name} held={flow.hasKey} />
		</div>
	);
}

/** What becomes of the token once a step is through with it. */
function TokenAfter({
	step,
	name,
	held,
}: {
	step: Step;
	name: string;
	held: boolean;
}) {
	return (
		<p className="text-muted-foreground flex gap-1.5 text-[13px]">
			<Lock className="mt-[3px] size-3 shrink-0" aria-hidden />
			<span>
				{held
					? step === "ownership"
						? "We keep the token in this tab, and nowhere else, to set the mail records two steps from now. Delete it in Cloudflare once those are set."
						: "We keep the token in this tab until you leave setup, in case you try again. Delete it in Cloudflare when you're done."
					: "This tab has forgotten the token. Delete it in Cloudflare too."}{" "}
				It's the one named <TokenName name={name} />.{" "}
				<Out href={TOKENS_URL}>Open API tokens</Out>
			</span>
		</p>
	);
}

function Stopped({
	state,
	keyUrl,
	step,
	name,
	flow,
}: {
	state: Extract<KeyFlow, { at: "problem" }>;
	keyUrl: string;
	step: Step;
	name: string;
	flow: Flow;
}) {
	const { text } = PROBLEMS[state.problem]({
		name,
		midway: state.during === "applying",
		message: state.message,
	});
	const next = PROBLEM_NEXT[state.problem];
	const routing = state.problem === "email-routing-permission";
	// Cloudflare's own words only where ours can't say what happened.
	const quoted = state.problem === "cloudflare" || state.problem === "request";
	return (
		<div className="flex flex-col gap-4">
			<div role="alert">
				<Note tone="warning" icon={<CircleAlert />}>
					<p>{text}</p>
					{quoted && state.message ? (
						<p className="text-foreground/90 border-border bg-panel mt-2 rounded-md border px-2.5 py-1.5 font-mono text-[12.5px] break-words">
							{state.message}
						</p>
					) : null}
					{routing ? (
						<Out href={EMAIL_ROUTING_URL} className="mt-2">
							Open Email Routing in Cloudflare
						</Out>
					) : null}
					{next === "key" ? (
						<Out href={keyUrl} className="mt-2">
							Create a new token on Cloudflare
						</Out>
					) : null}
				</Note>
			</div>
			{next === "key" ? (
				<TokenField onSubmit={flow.check} onCancel={flow.close} />
			) : (
				<div className="flex flex-wrap items-center gap-2">
					<BigButton className="h-10" onClick={() => flow.check()}>
						<RotateCw />
						Check again
					</BigButton>
					{routing ? (
						<TokenPage keyUrl={keyUrl} onOpen={flow.replaceKey} tone="ghost">
							Create a new token
						</TokenPage>
					) : null}
					<BigButton tone="ghost" className="h-10" onClick={flow.close}>
						Cancel
					</BigButton>
				</div>
			)}
			<p className="text-muted-foreground text-[13px]">
				You can always {BY_HAND[step]}.
			</p>
		</div>
	);
}

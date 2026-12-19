"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, RotateCw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createContext, use, useEffect, useState } from "react";

import { SplitShell } from "@/components/auth-shell";
import { BigButton } from "@/components/form";
import {
	fadeVariants,
	stepVariants,
	useReducedMotion,
} from "@/components/motion";
import { Spinner } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { client, orpc } from "@/utils/orpc";

import { StepProgress } from "./frame";
import {
	type Facts,
	type InboxMessage,
	indexOf,
	previousStep,
	resolveStep,
	type StepId,
} from "./model";
import { OnboardingBand, OnboardingStage } from "./stage";
import { AddressesStep } from "./steps/addresses";
import { DnsStep } from "./steps/dns";
import { DomainStep } from "./steps/domain";
import { DoneStep } from "./steps/done";
import { OwnershipStep } from "./steps/ownership";
import { TestStep } from "./steps/test";

/** What is typed but not saved yet, so the stage can show it as it's typed. */
export type Drafts = {
	domain: string;
	addresses: AddressDraft[];
};

export type AddressDraft = { id: string; local: string; name: string };

/** What the test step has seen, for the stage and the done step. */
export type Live = { arrival: InboxMessage | null; sentTo: string | null };

/**
 * How the trip to the DNS host's own page ended, read from the address the
 * host sent the customer back to. `error` is the host's word for what went
 * wrong, null when it applied the records.
 */
export type ConnectReturn = { error: string | null };

type Flow = {
	facts: Facts;
	step: StepId;
	go: (step: StepId) => void;
	back: () => void;
	/** Reloads the server's view of the setup. */
	refresh: () => Promise<void>;
	/** Marks setup as done for now and opens the inbox. */
	finishLater: () => void;
	finishing: boolean;
	drafts: Drafts;
	setDrafts: (update: (drafts: Drafts) => Drafts) => void;
	live: Live;
	setLive: (update: (live: Live) => Live) => void;
	/**
	 * A Cloudflare API token pasted during this visit for this domain, so one
	 * paste sets the ownership record and the mail records. It is held here and
	 * nowhere else.
	 * It never goes into storage, the address or a query cache, and it is gone
	 * when the setup closes.
	 */
	cloudflareKey: string | null;
	setCloudflareKey: (key: string | null) => void;
	/** Set on the step the DNS host sent the customer back to. */
	connectReturn: ConnectReturn | null;
};

const FlowContext = createContext<Flow | null>(null);

export function useFlow() {
	const flow = use(FlowContext);
	if (!flow) throw new Error("useFlow outside the onboarding flow");
	return flow;
}

const STEP_VIEWS: Record<StepId, () => React.ReactNode> = {
	domain: DomainStep,
	ownership: OwnershipStep,
	addresses: AddressesStep,
	dns: DnsStep,
	test: TestStep,
	done: DoneStep,
};

/**
 * The guided setup. The server's facts decide which steps can open; the URL
 * holds the step being looked at, so a refresh resumes it and the browser's
 * back and forward buttons walk the steps.
 */
export function OnboardingFlow() {
	const params = useSearchParams();
	const domainParam = params.get("domain");
	// A failed load shows in place (LoadFailed below), not also as a toast.
	const meta = { quiet: true };
	const state = useQuery(orpc.onboarding.state.queryOptions({ meta }));
	// The Domains page can open the setup for a domain other than the first.
	const other = Boolean(
		domainParam && state.data && state.data.domain?.id !== domainParam,
	);
	const domains = useQuery(
		orpc.domains.list.queryOptions({ enabled: other, meta }),
	);
	const addresses = useQuery(
		orpc.addresses.list.queryOptions({ enabled: other, meta }),
	);

	if (state.isError || (other && (domains.isError || addresses.isError))) {
		return (
			<FlowShell>
				<LoadFailed
					onRetry={() => {
						void state.refetch();
						if (other) {
							void domains.refetch();
							void addresses.refetch();
						}
					}}
				/>
			</FlowShell>
		);
	}
	if (!state.data || (other && (!domains.data || !addresses.data))) {
		return (
			<FlowShell>
				<div
					role="status"
					className="text-muted-foreground flex items-center gap-2.5 text-[14px]"
				>
					<Spinner />
					Loading your setup
				</div>
			</FlowShell>
		);
	}

	const data = state.data;
	const domain = other
		? (domains.data?.find((item) => item.id === domainParam) ?? null)
		: data.domain;
	const facts: Facts = {
		user: data.user,
		onboarded: data.onboardedAt !== null,
		domain,
		addresses:
			other && domain
				? (addresses.data ?? [])
						.filter((address) => address.email.endsWith(`@${domain.name}`))
						.map(({ id, email, displayName }) => ({ id, email, displayName }))
				: data.addresses,
		limits: data.limits,
	};
	return <Flow facts={facts} />;
}

function Flow({ facts }: { facts: Facts }) {
	const router = useRouter();
	const params = useSearchParams();
	const queryClient = useQueryClient();
	const reduce = useReducedMotion();
	const step = resolveStep(params.get("step"), facts);

	// The slide follows the direction of travel, also for the browser's buttons.
	const [shown, setShown] = useState(step);
	const [direction, setDirection] = useState(1);
	const [moved, setMoved] = useState(false);
	if (shown !== step) {
		setDirection(indexOf(step) >= indexOf(shown) ? 1 : -1);
		setShown(step);
		setMoved(true);
	}

	const [drafts, setDrafts] = useState<Drafts>({ domain: "", addresses: [] });
	const [live, setLive] = useState<Live>({ arrival: null, sentTo: null });
	const [heldKey, setHeldKey] = useState<{
		domainId: string;
		key: string;
	} | null>(null);
	const domainId = facts.domain?.id ?? null;
	// How the DNS host's page ended, read once: a refresh doesn't show it again.
	const [returned, setReturned] = useState(() =>
		params.has("connected") || params.has("error")
			? { step: params.get("step"), error: params.get("error") }
			: null,
	);
	useEffect(() => {
		const search = new URLSearchParams(window.location.search);
		if (!search.has("connected") && !search.has("error")) return;
		search.delete("connected");
		search.delete("error");
		window.history.replaceState(null, "", `?${search}`);
	}, []);

	const go = (next: StepId) => {
		const search = new URLSearchParams(window.location.search);
		search.set("step", next);
		window.history.pushState(null, "", `?${search}`);
		setReturned(null);
	};

	const complete = useMutation({
		mutationFn: () => client.onboarding.complete(),
	});
	const finishLater = () =>
		complete.mutate(undefined, {
			onSuccess: () => {
				router.push("/mail/inbox");
				router.refresh();
			},
		});

	const flow: Flow = {
		facts,
		step,
		go,
		back: () => {
			const previous = previousStep(step);
			if (previous) go(previous);
		},
		refresh: () =>
			queryClient.invalidateQueries({ queryKey: orpc.key() }).then(() => {}),
		finishLater,
		finishing: complete.isPending,
		drafts,
		setDrafts,
		live,
		setLive,
		// A token pasted for one domain is never offered to another.
		cloudflareKey: heldKey?.domainId === domainId ? heldKey.key : null,
		setCloudflareKey: (key) =>
			setHeldKey(key && domainId ? { domainId, key } : null),
		connectReturn: returned?.step === step ? { error: returned.error } : null,
	};

	const View = STEP_VIEWS[step];

	return (
		<FlowContext value={flow}>
			<FlowShell
				stage={<OnboardingStage />}
				band={<OnboardingBand />}
				onboarded={facts.onboarded}
				onSignOut={() => setHeldKey(null)}
			>
				<StepProgress step={step} />
				<div className="relative">
					<AnimatePresence mode="wait" initial={false} custom={direction}>
						<motion.div
							key={step}
							data-onboarding-step={step}
							custom={direction}
							variants={reduce ? fadeVariants : stepVariants}
							initial="enter"
							animate="center"
							exit="exit"
						>
							<View />
						</motion.div>
					</AnimatePresence>
					<StepFocus step={step} enabled={moved} />
				</div>
			</FlowShell>
		</FlowContext>
	);
}

/**
 * Moves keyboard and screen-reader focus to the new step's heading once it
 * has slid in, unless the step already focused one of its own fields.
 */
function StepFocus({ step, enabled }: { step: StepId; enabled: boolean }) {
	useEffect(() => {
		if (!enabled) return;
		const timer = window.setTimeout(() => {
			const root = document.querySelector<HTMLElement>(
				`[data-onboarding-step="${step}"]`,
			);
			if (!root || root.contains(document.activeElement)) return;
			root.querySelector<HTMLElement>("[data-step-heading]")?.focus();
		}, 260);
		return () => window.clearTimeout(timer);
	}, [step, enabled]);
	return null;
}

function FlowShell({
	stage,
	band,
	onboarded,
	onSignOut,
	children,
}: {
	stage?: React.ReactNode;
	band?: React.ReactNode;
	onboarded?: boolean;
	/** Runs as sign-out starts, before the session ends. */
	onSignOut?: () => void;
	children: React.ReactNode;
}) {
	const router = useRouter();
	return (
		<SplitShell
			width="flow"
			stage={stage ?? <div className="flex-1" />}
			band={band}
			actions={
				<>
					{onboarded ? (
						<Link
							href="/mail/inbox"
							className="focus-ring text-muted-foreground hover:bg-hover hover:text-foreground flex h-10 items-center rounded-lg px-3 text-[13.5px] font-medium"
						>
							Go to inbox
						</Link>
					) : null}
					<button
						type="button"
						aria-label="Sign out"
						title="Sign out"
						onClick={() => {
							onSignOut?.();
							void authClient.signOut({
								fetchOptions: { onSuccess: () => router.push("/login") },
							});
						}}
						className="focus-ring text-muted-foreground hover:bg-hover hover:text-foreground grid size-10 place-items-center rounded-lg"
					>
						<LogOut className="size-4" />
					</button>
				</>
			}
		>
			{children}
		</SplitShell>
	);
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
	return (
		<div role="alert">
			<h1 className="text-[26px] font-medium tracking-[-0.03em]">
				We couldn't load your setup
			</h1>
			<p className="text-muted-foreground mt-2.5 text-[14.5px] leading-relaxed">
				Nothing you did is lost. This is usually a dropped connection or the
				server restarting; try again in a moment.
			</p>
			<BigButton className="mt-6" onClick={onRetry}>
				<RotateCw />
				Try again
			</BigButton>
		</div>
	);
}

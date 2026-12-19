"use client";

import type {
	CloudflareApplied,
	CloudflarePreview,
	CloudflareProblem,
	ZoneChange,
} from "@mail/api/auto-setup";
import { useReducer, useRef } from "react";

import { client } from "@/utils/orpc";

import { useFlow } from "./flow";
import { type Quiet, quiet, recordKind } from "./model";

/*
 * Setting a domain's records in Cloudflare with an API token the customer
 * pastes once. The ownership step and the DNS step walk the same states; the
 * token itself lives in the flow (see `cloudflareKey` there), so one paste
 * serves both.
 */

export type Planned = Extract<CloudflarePreview, { ok: true }>;
export type Applied = Extract<CloudflareApplied, { ok: true }>;

/** Why it stopped: one of Cloudflare's reasons, or our own request failing. */
export type Problem = CloudflareProblem | "request";

export type KeyFlow =
	| { at: "idle" }
	/** Making the token on Cloudflare's page and pasting it here. */
	| { at: "key" }
	/** Reading the zone. Nothing changes. */
	| { at: "checking" }
	| { at: "review"; preview: Planned }
	| { at: "applying"; preview: Planned }
	| { at: "done"; applied: Applied }
	| {
			at: "problem";
			problem: Problem;
			message: string;
			/** Whether anything can have changed before it stopped. */
			during: "checking" | "applying";
	  };

type KeyEvent =
	| { type: "open" }
	| { type: "check" }
	| { type: "previewed"; result: Quiet<CloudflarePreview> }
	| { type: "apply" }
	| { type: "applied"; result: Quiet<CloudflareApplied> }
	| { type: "close" };

const isBusy = (state: KeyFlow) =>
	state.at === "checking" || state.at === "applying";

function stopped(
	result: Quiet<CloudflarePreview | CloudflareApplied>,
	during: "checking" | "applying",
): KeyFlow | null {
	if (!result.ok)
		return {
			at: "problem",
			problem: "request",
			message: result.message,
			during,
		};
	if (!result.data.ok)
		return {
			at: "problem",
			problem: result.data.problem,
			message: result.data.message,
			during,
		};
	return null;
}

/**
 * Each event only counts in the state it belongs to, so a second click or a
 * late answer changes nothing.
 */
export function keyFlow(state: KeyFlow, event: KeyEvent): KeyFlow {
	switch (event.type) {
		case "open":
			return isBusy(state) ? state : { at: "key" };
		case "check":
			return isBusy(state) ? state : { at: "checking" };
		case "previewed": {
			if (state.at !== "checking") return state;
			const { result } = event;
			return (
				stopped(result, "checking") ??
				(result.ok && result.data.ok
					? { at: "review", preview: result.data }
					: state)
			);
		}
		case "apply":
			return state.at === "review"
				? { at: "applying", preview: state.preview }
				: state;
		case "applied": {
			if (state.at !== "applying") return state;
			const { result } = event;
			return (
				stopped(result, "applying") ??
				(result.ok && result.data.ok
					? { at: "done", applied: result.data }
					: state)
			);
		}
		// Reading the zone changes nothing, so it can be left; applying can't.
		case "close":
			return state.at === "applying" ? state : { at: "idle" };
	}
}

/**
 * What each problem means for the token: `key` when it can't do the job and
 * another has to be pasted, `retry` when the same one can try again.
 */
export const PROBLEM_NEXT: Record<Problem, "key" | "retry"> = {
	"key-invalid": "key",
	"zone-missing": "key",
	"dns-permission": "key",
	"email-routing-permission": "retry",
	cloudflare: "retry",
	request: "retry",
};

/** A token the way Cloudflare issues one; the server checks the same shape. */
const TOKEN = /^[A-Za-z0-9_-]{30,80}$/;

/**
 * The token in what was pasted: the token alone, or the "test this token"
 * command Cloudflare shows beside it, which carries it after Bearer.
 */
export function parseKey(text: string) {
	const value = (text.match(/Bearer\s+([^\s"']+)/)?.[1] ?? text).trim();
	return TOKEN.test(value) ? value : null;
}

/** Everything Cloudflare is asked to do, turning Email Routing off included. */
export const changeCount = (preview: Planned) =>
	preview.plan.changes.length + (preview.emailRouting ? 1 : 0);

type Removal = Extract<ZoneChange, { op: "remove" }>;

/** Removals side by side with the record of ours each one makes room for. */
export function removalGroups(changes: ZoneChange[]) {
	const groups = new Map<
		string,
		{ for: Removal["for"]; records: Removal["record"][] }
	>();
	for (const change of changes) {
		if (change.op !== "remove") continue;
		const key = `${change.for.type} ${change.for.name} ${change.for.value}`;
		const group = groups.get(key) ?? { for: change.for, records: [] };
		group.records.push(change.record);
		groups.set(key, group);
	}
	return [...groups.values()];
}

/** Why a record at the same name has to go before ours works, by its kind. */
const WHY: Record<string, (many: boolean) => string> = {
	MX: (many) =>
		`Mail is delivered to the servers the MX records name. While ${many ? "these stay" : "this one stays"}, mail keeps going to the old ${many ? "ones" : "one"}.`,
	SPF: () =>
		"A name can hold one SPF record. With two, receiving servers treat both as invalid.",
	DMARC: () =>
		"A name can hold one DMARC policy. With two, receiving servers ignore both.",
	DKIM: () =>
		"A DKIM name holds one key. Anything else there breaks the signature check.",
};

export const whyRemove = (group: ReturnType<typeof removalGroups>[number]) =>
	(
		WHY[recordKind(group.for)] ??
		((many: boolean) =>
			`${many ? "They sit" : "It sits"} at the name the new record needs.`)
	)(group.records.length > 1);

/** Tells two changes apart in a list. */
export const changeKey = (change: ZoneChange) =>
	change.op === "remove"
		? `remove ${change.record.id}`
		: `add ${change.record.type} ${change.record.name} ${change.record.value}`;

/**
 * The flow for one step, with the calls behind it. `onApplied` runs once
 * Cloudflare has taken the changes, so the step can check DNS at once.
 */
export function useKeyFlow({
	domainId,
	keep,
	onApplied,
}: {
	domainId: string;
	/** A later step needs the token again, so hold on to it after applying. */
	keep: boolean;
	onApplied: () => void;
}) {
	const { cloudflareKey, setCloudflareKey } = useFlow();
	const [state, dispatch] = useReducer(keyFlow, { at: "idle" });
	const busy = isBusy(state);
	// A check counts only while it's the latest: Cancel leaves it unanswered.
	const checks = useRef(0);

	/**
	 * Lets go of the token as soon as it has no further use: it can't do the
	 * job, or this step is through with it and no later step needs it.
	 */
	const settle = (
		result: Quiet<CloudflarePreview | CloudflareApplied>,
		through: boolean,
	) => {
		if (!result.ok) return;
		const spent = result.data.ok
			? through && !keep
			: PROBLEM_NEXT[result.data.problem] === "key";
		if (spent) setCloudflareKey(null);
	};

	/** Reads the zone with the token held, or with one just pasted. */
	const check = async (pasted?: string) => {
		const key = pasted?.trim() ?? cloudflareKey;
		if (busy) return;
		if (!key) return dispatch({ type: "open" });
		if (pasted) setCloudflareKey(key);
		const run = ++checks.current;
		dispatch({ type: "check" });
		const result = await quiet(
			client.domains.cloudflarePreview({ id: domainId, key }),
		);
		if (run !== checks.current) return;
		settle(
			result,
			result.ok && result.data.ok && changeCount(result.data) === 0,
		);
		dispatch({ type: "previewed", result });
	};

	const apply = async () => {
		if (state.at !== "review" || !cloudflareKey) return;
		dispatch({ type: "apply" });
		const result = await quiet(
			client.domains.cloudflareApply({ id: domainId, key: cloudflareKey }),
		);
		const applied = result.ok && result.data.ok ? result.data : null;
		settle(result, applied?.failed.length === 0);
		if (applied) onApplied();
		dispatch({ type: "applied", result });
	};

	return {
		state,
		busy,
		/** A token from this visit is still held, so nothing needs pasting. */
		hasKey: cloudflareKey !== null,
		start: () => check(),
		check,
		apply,
		close: () => {
			checks.current++;
			dispatch({ type: "close" });
		},
		/** Lets go of the token and asks for another. */
		replaceKey: () => {
			setCloudflareKey(null);
			dispatch({ type: "open" });
		},
		forgetKey: () => setCloudflareKey(null),
	};
}

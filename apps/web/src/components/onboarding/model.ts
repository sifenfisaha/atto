import { SETUP_STEPS, type SetupStepId } from "@/components/stage";
import type { client } from "@/utils/orpc";

export type OnboardingState = Awaited<
	ReturnType<typeof client.onboarding.state>
>;
export type DomainItem = Awaited<
	ReturnType<typeof client.domains.list>
>[number];
export type Providers = DomainItem["providers"];
export type DomainCheck = Awaited<ReturnType<typeof client.domains.check>>;
export type CheckedRecord = DomainCheck["records"][number];
export type Address = OnboardingState["addresses"][number];
export type InboxMessage = NonNullable<
	Awaited<ReturnType<typeof client.onboarding.inbox>>["message"]
>;

export type StepId = SetupStepId | "done";

/** What the server knows about the setup. Every step is derived from it. */
export type Facts = {
	user: OnboardingState["user"];
	onboarded: boolean;
	domain: DomainItem | null;
	addresses: Address[];
	limits: OnboardingState["limits"];
};

const hasDomain = (facts: Facts) => facts.domain !== null;
const isActive = (facts: Facts) => Boolean(facts.domain?.active);
const hasAddresses = (facts: Facts) =>
	isActive(facts) && facts.addresses.length > 0;

/**
 * The setup, as a table. `open` says whether a step can be shown yet (its
 * prerequisites exist on the server); `done` says whether the server already
 * has what the step makes. DNS and the test never count as done here: DNS is
 * asynchronous and the test is the person's own check, so they stay
 * revisitable and the setup resumes at DNS once addresses exist.
 */
export const STEPS: Record<
	StepId,
	{ open: (facts: Facts) => boolean; done: (facts: Facts) => boolean }
> = {
	domain: { open: () => true, done: hasDomain },
	ownership: { open: hasDomain, done: isActive },
	addresses: { open: isActive, done: hasAddresses },
	dns: { open: hasAddresses, done: () => false },
	test: { open: hasAddresses, done: () => false },
	done: { open: hasAddresses, done: () => false },
};

export const ORDER: StepId[] = [...SETUP_STEPS.map((step) => step.id), "done"];

export const indexOf = (step: StepId) => ORDER.indexOf(step);

export const isStepId = (value: string | null): value is StepId =>
	value !== null && (ORDER as string[]).includes(value);

/** Where a returning person picks up: the first step the server hasn't seen done. */
export function resumeStep(facts: Facts): StepId {
	return ORDER.find((step) => !STEPS[step].done(facts)) ?? "dns";
}

/** The step to show for a requested one, falling back when it can't open yet. */
export function resolveStep(requested: string | null, facts: Facts): StepId {
	return isStepId(requested) && STEPS[requested].open(facts)
		? requested
		: resumeStep(facts);
}

/** The step before this one in the walk. */
export const previousStep = (step: StepId): StepId | null =>
	indexOf(step) > 0 ? (ORDER[indexOf(step) - 1] as StepId) : null;

/** Records that must resolve for mail to flow, with how many already do. */
export function recordProgress(check: DomainCheck | undefined) {
	const required = check?.records.filter((record) => record.required) ?? [];
	return {
		total: required.length,
		found: required.filter((record) => record.status === "verified").length,
	};
}

/**
 * What mail for the domain still waits on once the steps are walked: the
 * first check, its required DNS records, then Amazon SES confirming DKIM
 * before mail can go out to other providers. "ready" waits on nothing.
 */
export type Standing = "checking" | "records" | "sending" | "ready";

export function standing(check: DomainCheck | undefined): Standing {
	if (!check) return "checking";
	const { found, total } = recordProgress(check);
	if (found < total) return "records";
	return check.sending === "pending" ? "sending" : "ready";
}

/**
 * While Amazon SES has sending pending, what it waits for: its DKIM records
 * to show up in DNS, or its own look at them once they have. Until a check
 * says which, "unknown".
 */
export function sendingWait(check: DomainCheck | undefined) {
	if (!check) return "unknown";
	const keys = check.records.filter(
		(record) => record.type === "CNAME" && record.name.includes("._domainkey."),
	);
	return keys.some((record) => record.status !== "verified")
		? "records"
		: "confirm";
}

/** The same words for a pending sender wherever it shows. */
export const SENDING_WAIT: Record<
	ReturnType<typeof sendingWait>,
	{ label: string; badge: string; title: string; text: string }
> = {
	records: {
		label: "Waiting on DNS",
		badge: "Sending: waiting on DNS",
		title: "Sending waits for the DKIM records",
		text: "Amazon SES signs the mail you send. It starts once it finds its DKIM records in DNS.",
	},
	confirm: {
		label: "Waiting on Amazon SES",
		badge: "Sending: waiting on Amazon SES",
		title: "Sending turns on by itself",
		text: "The DKIM records are in place. Amazon SES is confirming them, usually within minutes and at most 72 hours.",
	},
	unknown: {
		label: "Not ready yet",
		badge: "Sending: not ready yet",
		title: "Sending turns on by itself",
		text: "Amazon SES signs the mail you send. It starts once it confirms the DKIM records.",
	},
};

/** Why the outside half of sending is off while SES has the domain pending. */
export const REFUSED = "Until then, mail to other providers is refused.";

/**
 * What a record does, in the word mail people use for it: MX, SPF, DKIM
 * (the mail server's TXT keys and Amazon SES's CNAMEs alike) or DMARC.
 */
export function recordKind(record: {
	type: string;
	name: string;
	value: string;
}) {
	if (record.name.includes("._domainkey.")) return "DKIM";
	if (record.name.startsWith("_dmarc.")) return "DMARC";
	if (record.type === "TXT" && /^v=spf1\b/i.test(record.value)) return "SPF";
	return record.type;
}

/** Where a domain's DNS is hosted, in a few words. */
export function dnsHostLabel(providers: Providers) {
	if (providers.dns) return `DNS at ${providers.dns.name}`;
	if (providers.nameservers[0]) return `DNS at ${providers.nameservers[0]}`;
	return "We couldn't find its DNS servers";
}

/** A domain for a heading: its hyphens don't break the line. */
export const unbroken = (name: string) => name.replaceAll("-", "‑");

/** A local part someone might want: lowercase letters, digits, dots. */
export function slugLocal(value: string) {
	return value
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9._-]+/g, "")
		.replace(/^[._-]+|[._-]+$/g, "");
}

export const LOCAL_PART = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;

/**
 * Pulls a domain out of whatever was typed or pasted: a bare domain, a URL or
 * an email address. Returns null when nothing domain-shaped is there.
 */
export function parseDomain(input: string) {
	let value = input.trim().toLowerCase();
	if (!value) return null;
	value = value.replace(/^[a-z]+:\/\//, "");
	if (value.includes("@")) value = value.slice(value.lastIndexOf("@") + 1);
	value = value.split(/[/?#:\s]/)[0] ?? "";
	value = value.replace(/^www\./, "").replace(/\.$/, "");
	return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(value)
		? value
		: null;
}

export type Quiet<T> =
	| { ok: true; data: T }
	| { ok: false; message: string; code: string | null };

/**
 * Polls report "not yet" as data, and a failed poll shows inline instead of
 * as one of the app's error toasts every few seconds.
 */
export async function quiet<T>(call: Promise<T>): Promise<Quiet<T>> {
	try {
		return { ok: true, data: await call };
	} catch (error) {
		return {
			ok: false,
			message: error instanceof Error ? error.message : "Something went wrong.",
			code:
				typeof error === "object" && error && "code" in error
					? String((error as { code: unknown }).code)
					: null,
		};
	}
}

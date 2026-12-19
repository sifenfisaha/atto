import type { DnsRecord } from "@mail/jmap/admin";

/**
 * Setting a domain's records at its DNS host without copying them by hand.
 *
 * Domain Connect sends the customer to the DNS host's own approval page with
 * a signed link, and the host applies Atto's published template. Until a host
 * has onboarded that template, a Cloudflare customer can paste an API key
 * once: Atto reads the zone, shows what it will change, and applies it.
 */

/** How the records the domain needs right now can be set. */
export type AutoSetup =
	/** One click: the DNS host's own page lists the records and applies them. */
	| { kind: "connect"; provider: string; url: string }
	/** A Cloudflare API key the customer creates from `keyUrl` and pastes once. */
	| { kind: "cloudflare-key"; keyUrl: string }
	| { kind: "manual" };

/** A record as the DNS host's zone holds it. */
export type ZoneRecord = {
	/** The host's own id for the record. */
	id: string;
	type: string;
	/** Fully qualified, lowercase, without the trailing dot. */
	name: string;
	content: string;
	priority: number | null;
	/**
	 * The host refuses edits until the feature that owns the record is turned
	 * off, as Cloudflare does for Email Routing's records.
	 */
	locked: boolean;
};

/** One edit to a zone. Removals are applied before additions. */
export type ZoneChange =
	| {
			op: "remove";
			record: ZoneRecord;
			/** The expected record it stands in the way of. */
			for: DnsRecord;
	  }
	| { op: "add"; record: DnsRecord };

export type ZonePlan = {
	changes: ZoneChange[];
	/** Expected records the zone already holds exactly. */
	unchanged: DnsRecord[];
};

/** Why Cloudflare could not be read or changed. */
export type CloudflareProblem =
	/** Cloudflare refused the key: mistyped, expired or deleted. */
	| "key-invalid"
	/** The key cannot see the zone that holds the domain. */
	| "zone-missing"
	/** The key can see the zone but not edit its DNS records. */
	| "dns-permission"
	/** Email Routing holds the domain's mail and the key cannot turn it off. */
	| "email-routing-permission"
	/** Anything else Cloudflare answered; `message` says what. */
	| "cloudflare";

export type CloudflareFailure = {
	ok: false;
	problem: CloudflareProblem;
	message: string;
};

export type CloudflarePreview =
	| {
			ok: true;
			/** The Cloudflare zone holding the domain: example.com for mail.example.com. */
			zone: string;
			/** Email Routing holds the domain's mail records. Applying turns it off first. */
			emailRouting: boolean;
			plan: ZonePlan;
	  }
	| CloudflareFailure;

export type CloudflareApplied =
	| {
			ok: true;
			/** Changes Cloudflare accepted, turning Email Routing off included. */
			applied: number;
			failed: { change: ZoneChange; message: string }[];
	  }
	| CloudflareFailure;

/**
 * What the zone needs so the domain's names hold exactly the expected records.
 * Only names in `expected` are touched, and at those names only records that
 * compete with ours, by the same rule `checkRecords` applies to public DNS.
 */
export function planZone(
	_expected: DnsRecord[],
	_zone: ZoneRecord[],
): ZonePlan {
	throw new Error("planZone is not built yet");
}

import { Resolver } from "node:dns/promises";

import type { DnsRecord } from "@mail/jmap/admin";

export type DnsStatus = "verified" | "mismatch" | "missing" | "unknown";

/** What public DNS holds where an expected record belongs. */
export type RecordCheck = {
	/**
	 * `verified` when the name holds our value and nothing competing with it,
	 * `mismatch` when it holds something else (instead of ours or beside it),
	 * `missing` when it holds nothing of the kind, `unknown` when DNS did not
	 * answer.
	 */
	status: DnsStatus;
	/** The competing values found at the name, ours included. */
	found: string[];
};

/** Public resolvers, so answers do not depend on the server's own DNS. */
export function publicResolver(timeout = 4000, tries = 2) {
	const resolver = new Resolver({ timeout, tries });
	resolver.setServers(["1.1.1.1", "8.8.8.8"]);
	return resolver;
}

/** A name or value as DNS compares it: case, spacing and the trailing dot do not count. */
export const normalize = (value: string) =>
	value.replace(/\s+/g, " ").trim().replace(/\.$/, "").toLowerCase();

/** The part of a TXT record that identifies what it is for. */
const txtKind = (value: string) => value.split(/[;\s]/)[0]?.toLowerCase() ?? "";

/**
 * Whether a record found at an expected record's name stands in its way. A
 * CNAME cannot share its name with anything. Otherwise only the same type
 * competes, and for TXT only the same kind (another SPF policy, not a site
 * verification): a name has one set of MX hosts and one DMARC policy.
 */
export function competes(
	expected: { type: string; value: string },
	found: { type: string; value: string },
): boolean {
	if (expected.type === "CNAME" || found.type === "CNAME") return true;
	if (expected.type !== found.type) return false;
	return (
		expected.type !== "TXT" || txtKind(expected.value) === txtKind(found.value)
	);
}

const SPF_ALL = /^[-~?+]?all$/;

/**
 * Whether a value found where an expected record belongs does that record's
 * job. Values must match, except an SPF policy: a DNS host may merge our rules
 * into the policy already there (Domain Connect's SPFM does, and the spec says
 * not to demand an exact match), so a policy that holds every rule of ours
 * and still refuses, or softly refuses, everyone else will do.
 */
export function satisfies(
	expected: { type: string; value: string },
	value: string,
): boolean {
	if (normalize(value) === normalize(expected.value)) return true;
	if (
		expected.type !== "TXT" ||
		txtKind(expected.value) !== "v=spf1" ||
		txtKind(value) !== "v=spf1"
	)
		return false;
	const terms = normalize(value).split(" ");
	const last = terms.at(-1) ?? "";
	return (
		(last === "-all" || last === "~all") &&
		normalize(expected.value)
			.split(" ")
			.slice(1)
			.filter((term) => !SPF_ALL.test(term))
			.every((term) => terms.includes(term))
	);
}

/** The values public DNS holds at the record's name, of the record's type. */
async function valuesAt(
	resolver: Resolver,
	record: DnsRecord,
): Promise<string[]> {
	switch (record.type) {
		case "TXT":
			return (await resolver.resolveTxt(record.name)).map((chunks) =>
				chunks.join(""),
			);
		case "MX":
			return (await resolver.resolveMx(record.name))
				.sort((a, b) => a.priority - b.priority)
				.map((mx) => mx.exchange);
		case "CNAME":
			return resolver.resolveCname(record.name);
		case "SRV":
			return (await resolver.resolveSrv(record.name)).map(
				(srv) => `${srv.weight} ${srv.port} ${srv.name}`,
			);
		case "A":
			return resolver.resolve4(record.name);
	}
}

/** The values public DNS holds at the record's name that compete with it. */
const competing = async (resolver: Resolver, record: DnsRecord) =>
	(await valuesAt(resolver, record)).filter((value) =>
		competes(record, { type: record.type, value }),
	);

async function lookup(
	resolver: Resolver,
	record: DnsRecord,
): Promise<RecordCheck> {
	let found: string[];
	try {
		found = await competing(resolver, record);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		const absent = code === "ENOTFOUND" || code === "ENODATA";
		return { status: absent ? "missing" : "unknown", found: [] };
	}
	if (found.length === 0) return { status: "missing", found };
	// The A record of a mail host inside the customer's domain has no value
	// to compare: the page asks for "your server's IP address".
	if (record.type === "A") return { status: "verified", found };
	const ours = (value: string) => satisfies(record, value);
	// Another MX host or a second SPF policy beside ours still takes mail or
	// breaks the policy, so ours has to be the only one.
	return {
		status: found.every(ours) ? "verified" : "mismatch",
		found,
	};
}

/** Checks each expected record against public DNS. */
export async function checkRecords(
	records: DnsRecord[],
): Promise<RecordCheck[]> {
	const resolver = publicResolver();
	return Promise.all(records.map((record) => lookup(resolver, record)));
}

const ZONE_TTL = 10 * 60_000;
const zones = new Map<string, { zone: string; at: number }>();

/**
 * The DNS zone a domain lives in. For `dev.example.com` that is usually
 * `example.com`, and DNS providers take record names relative to the zone,
 * not to the domain being set up. Falls back to the domain itself.
 */
export async function zoneOf(domainName: string): Promise<string> {
	const cached = zones.get(domainName);
	if (cached && Date.now() - cached.at < ZONE_TTL) return cached.zone;
	const resolver = publicResolver(3000, 1);
	const labels = domainName.split(".");
	// The zone apex is the closest name with its own SOA record. Stop before
	// the top-level domain.
	for (let i = 0; i < labels.length - 1; i++) {
		const candidate = labels.slice(i).join(".");
		try {
			await resolver.resolveSoa(candidate);
			zones.set(domainName, { zone: candidate, at: Date.now() });
			return candidate;
		} catch {
			// Not an apex (or a CNAME, or it does not exist): try the parent.
		}
	}
	return domainName;
}

/** A record name as a DNS provider expects it: relative to the zone, "@" for the apex. */
export const hostIn = (name: string, zone: string) =>
	name === zone
		? "@"
		: name.endsWith(`.${zone}`)
			? name.slice(0, -zone.length - 1)
			: name;

/** Whether a TXT record with exactly this value is published at the name. */
export async function hasTxtRecord(
	name: string,
	value: string,
): Promise<boolean> {
	try {
		const found = (await publicResolver().resolveTxt(name)).map((chunks) =>
			chunks.join("").trim(),
		);
		return found.includes(value);
	} catch {
		return false;
	}
}

import { Resolver } from "node:dns/promises";

import type { DnsRecord } from "@mail/jmap/admin";

export type DnsStatus = "verified" | "mismatch" | "missing" | "unknown";

const normalize = (value: string) =>
	value.replace(/\s+/g, " ").trim().replace(/\.$/, "").toLowerCase();

/** The part of a TXT record that identifies what it is for. */
const txtKind = (value: string) => value.split(/[;\s]/)[0]?.toLowerCase() ?? "";

async function lookup(
	resolver: Resolver,
	record: DnsRecord,
): Promise<DnsStatus> {
	try {
		switch (record.type) {
			case "TXT": {
				const found = (await resolver.resolveTxt(record.name)).map((chunks) =>
					chunks.join(""),
				);
				if (found.some((value) => normalize(value) === normalize(record.value)))
					return "verified";
				const kind = txtKind(record.value);
				return found.some((value) => txtKind(value) === kind)
					? "mismatch"
					: "missing";
			}
			case "MX": {
				const found = await resolver.resolveMx(record.name);
				if (
					found.some((mx) => normalize(mx.exchange) === normalize(record.value))
				)
					return "verified";
				return found.length ? "mismatch" : "missing";
			}
			case "CNAME": {
				const found = await resolver.resolveCname(record.name);
				if (found.some((value) => normalize(value) === normalize(record.value)))
					return "verified";
				return found.length ? "mismatch" : "missing";
			}
			case "SRV": {
				const found = await resolver.resolveSrv(record.name);
				const [, port, target] = record.value.split(" ");
				const ok = found.some(
					(srv) =>
						String(srv.port) === port &&
						normalize(srv.name) === normalize(target ?? ""),
				);
				return ok ? "verified" : found.length ? "mismatch" : "missing";
			}
			case "A": {
				const found = await resolver.resolve4(record.name);
				return found.length ? "verified" : "missing";
			}
			default:
				return "unknown";
		}
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOTFOUND" || code === "ENODATA") return "missing";
		return "unknown";
	}
}

/** Checks each expected record against public DNS. */
export async function checkRecords(records: DnsRecord[]): Promise<DnsStatus[]> {
	const resolver = new Resolver({ timeout: 4000, tries: 2 });
	resolver.setServers(["1.1.1.1", "8.8.8.8"]);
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
	const resolver = new Resolver({ timeout: 3000, tries: 1 });
	resolver.setServers(["1.1.1.1", "8.8.8.8"]);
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
	const resolver = new Resolver({ timeout: 4000, tries: 2 });
	resolver.setServers(["1.1.1.1", "8.8.8.8"]);
	try {
		const found = (await resolver.resolveTxt(name)).map((chunks) =>
			chunks.join("").trim(),
		);
		return found.includes(value);
	} catch {
		return false;
	}
}

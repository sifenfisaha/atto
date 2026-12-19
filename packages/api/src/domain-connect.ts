import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

import type { DnsRecord } from "@mail/jmap/admin";
import { z } from "zod";

import { publicResolver } from "./dns";

/**
 * Domain Connect's synchronous flow (draft-ietf-dconn-domainconnect): Atto
 * finds the DNS host from the zone's `_domainconnect` TXT record, asks whether
 * it has onboarded Atto's template, and links the customer to the host's own
 * page with a signed request that applies one group of the template.
 */

/** The key Atto signs Domain Connect links with. Null turns the feature off. */
export type DomainConnectConfig = {
	/** PKCS#8 PEM of the RSA private key. */
	privateKey: string;
	/** The `key` parameter: the TXT label under the public key domain. */
	keyId: string;
};

export type DomainConnectEnv = {
	DOMAIN_CONNECT_PRIVATE_KEY?: string;
	DOMAIN_CONNECT_KEY_ID?: string;
};

type TemplateRecord = {
	groupId: "ownership" | "mail";
	essential?: "OnApply";
} & (
	| {
			type: "TXT";
			host: string;
			data: string;
			ttl: number;
			txtConflictMatchingMode?: "Prefix";
			txtConflictMatchingPrefix?: string;
	  }
	| {
			type: "MX";
			host: string;
			pointsTo: string;
			priority: number;
			ttl: number;
	  }
	| { type: "CNAME"; host: string; pointsTo: string; ttl: number }
	| { type: "SPFM"; host: string; spfRules: string }
);

const dkim = (n: 1 | 2 | 3): TemplateRecord => ({
	groupId: "mail",
	type: "CNAME",
	host: `%dkim${n}%._domainkey`,
	pointsTo: `%dkim${n}%.dkim.amazonses.com`,
	ttl: 3600,
});

/**
 * Atto's template as published in github.com/Domain-Connect/Templates.
 * `domain-connect/atto.seefun.dev.mail.json` holds the same object; a test
 * keeps the two equal. A DNS host applies its own onboarded copy, so a link is
 * only made when these records render exactly the records Atto asks for.
 */
export const TEMPLATE = {
	providerId: "atto.seefun.dev",
	providerName: "Atto",
	serviceId: "mail",
	serviceName: "Email hosting",
	version: 1,
	logoUrl: "https://atto.seefun.dev/icon.svg",
	description:
		"Sets up a domain for email hosted by Atto. Group ownership publishes the TXT record that proves the customer controls the domain. Group mail publishes receiving (MX), sending through Amazon SES (SPF, three DKIM CNAMEs, a bounce subdomain), the DMARC policy and TLS reporting.",
	variableDescription:
		"verifytoken: the 32-character hex token Atto shows for the domain; dkim1, dkim2, dkim3: the domain's three Amazon SES DKIM tokens, one DNS label each; sesregion: the Amazon SES region Atto sends through, one DNS label",
	syncPubKeyDomain: "atto.seefun.dev",
	syncRedirectDomain: "mail.seefun.dev",
	records: [
		{
			groupId: "ownership",
			type: "TXT",
			host: "_atto-verify",
			data: "atto-verify=%verifytoken%",
			ttl: 3600,
			txtConflictMatchingMode: "Prefix",
			txtConflictMatchingPrefix: "atto-verify=",
			essential: "OnApply",
		},
		{
			groupId: "mail",
			type: "MX",
			host: "@",
			pointsTo: "mx.seefun.dev",
			priority: 10,
			ttl: 3600,
		},
		{ groupId: "mail", type: "SPFM", host: "@", spfRules: "mx" },
		{
			groupId: "mail",
			type: "TXT",
			host: "_dmarc",
			data: "v=DMARC1; p=reject; rua=mailto:postmaster@%fqdn%",
			ttl: 3600,
			txtConflictMatchingMode: "Prefix",
			txtConflictMatchingPrefix: "v=DMARC1",
			essential: "OnApply",
		},
		{
			groupId: "mail",
			type: "TXT",
			host: "_smtp._tls",
			data: "v=TLSRPTv1; rua=mailto:postmaster@%fqdn%",
			ttl: 3600,
			txtConflictMatchingMode: "Prefix",
			txtConflictMatchingPrefix: "v=TLSRPTv1",
			essential: "OnApply",
		},
		dkim(1),
		dkim(2),
		dkim(3),
		{
			groupId: "mail",
			type: "MX",
			host: "bounce",
			pointsTo: "feedback-smtp.%sesregion%.amazonses.com",
			priority: 10,
			ttl: 3600,
			essential: "OnApply",
		},
		{
			groupId: "mail",
			type: "SPFM",
			host: "bounce",
			spfRules: "include:amazonses.com",
		},
	] satisfies TemplateRecord[],
};

/** A single DNS label: the `key` parameter and the label of the TXT record. */
const KEY_LABEL =
	/^(?:_[a-z0-9-]{1,62}|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)$/i;

/**
 * Reads the signing key off the environment. Null when either value is
 * empty; a value that is set but unusable stops the app, so a broken key is
 * found at deploy time rather than by customers never seeing the button.
 */
export function createDomainConnectConfig(
	env: DomainConnectEnv,
): DomainConnectConfig | null {
	const pem = env.DOMAIN_CONNECT_PRIVATE_KEY?.trim().replaceAll("\\n", "\n");
	const keyId = env.DOMAIN_CONNECT_KEY_ID?.trim();
	if (!pem || !keyId) return null;
	let key: ReturnType<typeof createPrivateKey>;
	try {
		key = createPrivateKey(pem);
	} catch {
		throw new Error(
			"DOMAIN_CONNECT_PRIVATE_KEY is not a PEM private key. Write its line breaks as \\n.",
		);
	}
	if (key.asymmetricKeyType !== "rsa")
		throw new Error("DOMAIN_CONNECT_PRIVATE_KEY must be an RSA key (RS256).");
	if (!KEY_LABEL.test(keyId))
		throw new Error(
			`DOMAIN_CONNECT_KEY_ID must be one DNS label, like _dcpubkeyv1, not "${keyId}".`,
		);
	return {
		privateKey: key.export({ type: "pkcs8", format: "pem" }).toString(),
		keyId,
	};
}

/**
 * The TXT records that publish the public key at `<keyId>.<syncPubKeyDomain>`,
 * in the spec's `p=<n>,a=RS256,d=<base64 fragment>` form. Each record stays
 * under 255 characters, as DNS hosts and Cloudflare's checker expect.
 */
export function publicKeyRecords(
	privateKeyPem: string,
	keyId: string,
): { name: string; values: string[] } {
	const der = createPublicKey(privateKeyPem)
		.export({ type: "spki", format: "der" })
		.toString("base64");
	const fragments = der.match(/.{1,200}/g) ?? [];
	return {
		name: `${keyId}.${TEMPLATE.syncPubKeyDomain}`,
		values: fragments.map((d, i) => `p=${i + 1},a=RS256,d=${d}`),
	};
}

/** The domain/host split of the apply request, and the name records hang off. */
type Scope = { domain: string; host: string; fqdn: string };

/** A record as one line: everything the template decides about it. */
const line = (
	type: string,
	name: string,
	priority: number | null,
	value: string,
) => `${type} ${name} ${priority ?? "-"} ${value}`;

const ALL_TERM = /^[-+~?]?all$/i;

/**
 * SPF is compared by its rules alone: SPFM leaves the `all` term, and any
 * merge with rules already published, to the DNS host.
 */
function lineOf(record: DnsRecord): string {
	const name = record.name.toLowerCase();
	if (record.type === "TXT" && /^v=spf1(\s|$)/i.test(record.value)) {
		const rules = record.value
			.trim()
			.split(/\s+/)
			.slice(1)
			.filter((term) => !ALL_TERM.test(term));
		return line("SPF", name, null, rules.join(" "));
	}
	const value =
		record.type === "TXT"
			? record.value
			: record.value.toLowerCase().replace(/\.$/, "");
	return line(record.type, name, record.priority, value);
}

/** The template record as a line, its variables not yet filled in. */
function patternOf(record: TemplateRecord, scope: Scope): string {
	const name =
		record.host === "@" || record.host === ""
			? scope.fqdn
			: `${record.host}.${scope.fqdn}`;
	switch (record.type) {
		case "SPFM":
			return line("SPF", name, null, record.spfRules);
		case "TXT":
			return line("TXT", name, null, record.data);
		case "MX":
			return line("MX", name, record.priority, record.pointsTo);
		case "CNAME":
			return line("CNAME", name, null, record.pointsTo);
	}
}

/**
 * Template variables only ever stand for one lowercase label, such as a token
 * or a region inside a fixed name. A link can therefore never point a record
 * anywhere the template does not already name.
 */
const VARIABLE_VALUE = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Matches a record's line against a template record's pattern. Returns the
 * variables bound so far plus any this record binds, or null when it does not
 * fit or contradicts a value bound earlier.
 */
function bind(
	pattern: string,
	text: string,
	scope: Scope,
	bound: Record<string, string>,
): Record<string, string> | null {
	const fixed: Record<string, string> = {
		...bound,
		domain: scope.domain,
		host: scope.host,
		fqdn: scope.fqdn,
	};
	const names: string[] = [];
	const source = pattern
		.split(/(%[A-Za-z0-9_-]+%)/)
		.map((part) => {
			const name = /^%([A-Za-z0-9_-]+)%$/.exec(part)?.[1];
			if (name === undefined) return literal(part);
			const value = fixed[name];
			if (value !== undefined) return literal(value);
			names.push(name);
			return `(${VARIABLE_VALUE})`;
		})
		.join("");
	const match = new RegExp(`^${source}$`).exec(text);
	if (!match) return null;
	const result = { ...bound };
	for (const [i, name] of names.entries()) {
		const value = match[i + 1] as string;
		if (result[name] !== undefined && result[name] !== value) return null;
		result[name] = value;
	}
	return result;
}

/**
 * The template group and variables that render exactly these records, one
 * template record for each, or null when no group does. A record the template
 * cannot express, a missing one, or a value that has drifted from the
 * template means no link, so a stale template never applies wrong records.
 */
function matchTemplate(
	records: DnsRecord[],
	scope: Scope,
): { groupId: string; variables: Record<string, string> } | null {
	const lines = records.map(lineOf);
	const groups = [...new Set(TEMPLATE.records.map((r) => r.groupId))];
	for (const groupId of groups) {
		const group = TEMPLATE.records.filter((r) => r.groupId === groupId);
		if (group.length !== lines.length) continue;
		const unused = [...lines];
		let variables: Record<string, string> | null = {};
		for (const record of group) {
			const pattern = patternOf(record, scope);
			let next: Record<string, string> | null = null;
			for (const [i, text] of unused.entries()) {
				next = bind(pattern, text, scope, variables);
				if (next) {
					unused.splice(i, 1);
					break;
				}
			}
			variables = next;
			if (!variables) break;
		}
		if (variables) return { groupId, variables };
	}
	return null;
}

/** The apply request's `domain` and `host`: the zone, and the labels above it. */
function scopeOf(zone: string, domainName: string): Scope | null {
	const z = zone.toLowerCase();
	const fqdn = domainName.toLowerCase();
	if (fqdn === z) return { domain: z, host: "", fqdn };
	if (!fqdn.endsWith(`.${z}`)) return null;
	return { domain: z, host: fqdn.slice(0, -z.length - 1), fqdn };
}

/** Percent-encodes everything but RFC 3986's unreserved characters. */
const encode = (text: string) =>
	encodeURIComponent(text).replace(
		/[!'()*]/g,
		(c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
	);

/**
 * The signed apply URL. Per the spec the canonical string is every parameter
 * but `sig` and `key`, encoded and sorted by name; `key` and then `sig` are
 * appended unsigned, `sig` last as Cloudflare requires.
 */
function applyUrl(
	config: DomainConnectConfig,
	urlSyncUX: string,
	scope: Scope,
	match: { groupId: string; variables: Record<string, string> },
	redirectUri: string,
): string {
	const params: [string, string][] = [
		["domain", scope.domain],
		...(scope.host ? ([["host", scope.host]] as [string, string][]) : []),
		["groupId", match.groupId],
		["redirect_uri", redirectUri],
		...Object.entries(match.variables),
	];
	const query = params
		.map(([name, value]) => [encode(name), encode(value)] as const)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([name, value]) => `${name}=${value}`)
		.join("&");
	const sig = sign("sha256", Buffer.from(query), config.privateKey).toString(
		"base64",
	);
	const path = `/v2/domainTemplates/providers/${encode(TEMPLATE.providerId)}/services/${encode(TEMPLATE.serviceId)}/apply`;
	return `${urlSyncUX}${path}?${query}&key=${encode(config.keyId)}&sig=${encode(sig)}`;
}

/** An https URL prefix with no query or fragment, as settings must give. */
const urlPrefix = z
	.string()
	.max(2048)
	.refine((value) => {
		try {
			const url = new URL(value);
			return url.protocol === "https:" && !url.search && !url.hash;
		} catch {
			return false;
		}
	})
	.transform((value) => value.replace(/\/+$/, ""));

const Settings = z.object({
	providerId: z.string().min(1).max(63),
	providerName: z.string().min(1).max(255),
	providerDisplayName: z.string().min(1).max(255).optional(),
	urlSyncUX: urlPrefix.optional(),
	urlAPI: urlPrefix,
	crit: z.array(z.string()).optional(),
});

/** Settings properties Atto acts on. A host that marks another one critical is skipped. */
const UNDERSTOOD = new Set([
	"providerId",
	"providerName",
	"providerDisplayName",
	"urlSyncUX",
	"urlAPI",
]);

/** A DNS host that applies Atto's template in the synchronous flow. */
type ConnectHost = { provider: string; urlSyncUX: string };

const TIMEOUT = 3000;
const MAX_BODY = 64 * 1024;
const FOUND_TTL = 10 * 60_000;
const FAILED_TTL = 60_000;
const hosts = new Map<string, { host: ConnectHost | null; until: number }>();

/** Networks a customer's zone must not send Atto's server into. */
const INTERNAL = new BlockList();
for (const [network, bits] of [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.168.0.0", 16],
] as const)
	INTERNAL.addSubnet(network, bits, "ipv4");
for (const [network, bits] of [
	["::", 128],
	["::1", 128],
	["fc00::", 7],
	["fe80::", 10],
] as const)
	INTERNAL.addSubnet(network, bits, "ipv6");

/** Tests turn this on to reach their stand-in on 127.0.0.1. */
export const discoveryNetwork = { allowInternal: false };

/**
 * Refuses a host that resolves into a private network. Anyone who signs up
 * controls their zone's `_domainconnect` record, and with it where these
 * requests go, so the spec asks to keep them out of the server's own network.
 */
async function assertPublic(url: string) {
	if (discoveryNetwork.allowInternal) return;
	const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
	const family = isIP(host);
	const addresses = family
		? [{ address: host, family }]
		: await lookup(host, { all: true, verbatim: true });
	for (const { address, family } of addresses) {
		const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
		const internal = mapped
			? INTERNAL.check(mapped, "ipv4")
			: INTERNAL.check(address, family === 6 ? "ipv6" : "ipv4");
		if (internal) throw new Error(`${host} points into a private network`);
	}
}

/**
 * Fetches a URL the customer's zone pointed at, so bounded as the spec asks:
 * a public address, a short timeout, no redirects, and a capped body.
 */
async function get(url: string): Promise<{ status: number; body: string }> {
	await assertPublic(url);
	const response = await fetch(url, {
		headers: { accept: "application/json" },
		redirect: "error",
		signal: AbortSignal.timeout(TIMEOUT),
		cache: "no-store",
	});
	const reader = response.body?.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	while (reader) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_BODY) {
			await reader.cancel();
			throw new Error(`${url} answered with more than ${MAX_BODY} bytes`);
		}
		chunks.push(value);
	}
	return {
		status: response.status,
		body: Buffer.concat(chunks).toString("utf8"),
	};
}

/** The `_domainconnect` record must be an authority and optional path only. */
function isPrefix(text: string): boolean {
	if (text.includes("://")) return false;
	try {
		const url = new URL(`https://${text}/v2`);
		return !url.search && !url.hash && !url.username && !url.password;
	} catch {
		return false;
	}
}

async function discoveryPrefixes(zone: string): Promise<string[]> {
	try {
		const records = await publicResolver(2000, 1).resolveTxt(
			`_domainconnect.${zone}`,
		);
		return records.map((chunks) => chunks.join("").trim()).filter(isPrefix);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOTFOUND" || code === "ENODATA") return [];
		throw error;
	}
}

/** Discovery, settings, then the template check. Null when any says no. */
async function lookUp(zone: string): Promise<ConnectHost | null> {
	let failure: unknown = null;
	for (const prefix of await discoveryPrefixes(zone)) {
		try {
			const answer = await get(`https://${prefix}/v2/${encode(zone)}/settings`);
			if (answer.status === 404) continue;
			if (answer.status !== 200)
				throw new Error(`Settings answered ${answer.status}`);
			const settings = Settings.parse(JSON.parse(answer.body));
			if (settings.crit?.some((name) => !UNDERSTOOD.has(name))) return null;
			if (!settings.urlSyncUX) return null;
			const support = await get(
				`${settings.urlAPI}/v2/domainTemplates/providers/${encode(TEMPLATE.providerId)}/services/${encode(TEMPLATE.serviceId)}`,
			);
			if (support.status === 404) return null;
			if (support.status < 200 || support.status > 299)
				throw new Error(`Template check answered ${support.status}`);
			return {
				provider: settings.providerDisplayName ?? settings.providerName,
				urlSyncUX: settings.urlSyncUX,
			};
		} catch (error) {
			failure = error;
		}
	}
	if (failure) throw failure;
	return null;
}

/**
 * The zone's DNS host if it applies Atto's template, cached per zone. A
 * failed lookup is remembered briefly, so a host that hangs costs one timeout
 * a minute rather than one per page load.
 */
async function connectHost(zone: string): Promise<ConnectHost | null> {
	const cached = hosts.get(zone);
	if (cached && Date.now() < cached.until) return cached.host;
	let host: ConnectHost | null = null;
	let ttl = FOUND_TTL;
	try {
		host = await lookUp(zone);
	} catch (error) {
		console.error(`Domain Connect discovery for ${zone} failed: ${error}`);
		ttl = FAILED_TTL;
	}
	hosts.set(zone, { host, until: Date.now() + ttl });
	return host;
}

/**
 * A signed link to the DNS host's own page that applies Atto's template for
 * these records. Null when the host has no Domain Connect, has not onboarded
 * the template, or the records do not fit the template.
 */
export async function connectLink(
	config: DomainConnectConfig,
	input: {
		/** The zone holding the domain: example.com for mail.example.com. */
		zone: string;
		domainName: string;
		/** The records the domain needs now, as `zoneFile` lists them. */
		records: DnsRecord[];
		/** Where the host sends the customer back. */
		redirectUri: string;
	},
): Promise<{ provider: string; url: string } | null> {
	const scope = scopeOf(input.zone, input.domainName);
	const match = scope && matchTemplate(input.records, scope);
	if (!scope || !match) return null;
	const host = await connectHost(scope.domain);
	if (!host) return null;
	return {
		provider: host.provider,
		url: applyUrl(config, host.urlSyncUX, scope, match, input.redirectUri),
	};
}

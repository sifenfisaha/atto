import { assertSet, CAP, type JmapClient, JmapError } from "./client";

/**
 * Stalwart management over its JMAP extension (`urn:stalwart:jmap`).
 * Covers what the app needs: domains, mailboxes (user accounts) and aliases.
 */

const USING = [CAP.core, CAP.stalwart];

export type DnsRecord = {
	/** Fully qualified name, without the trailing dot. */
	name: string;
	/** Name relative to the domain, as registrars expect it ("@" for the apex). */
	host: string;
	type: "MX" | "TXT" | "CNAME" | "SRV" | "A";
	value: string;
	priority: number | null;
	purpose: string;
	required: boolean;
};

export type Domain = {
	id: string;
	name: string;
	enabled: boolean;
	catchAllAddress: string | null;
	createdAt: string | null;
	mailHost: string | null;
	records: DnsRecord[];
};

export type MailAccount = {
	id: string;
	name: string;
	domainId: string;
	email: string;
	description: string | null;
	aliases: { name: string; domainId: string; enabled: boolean }[];
	admin: boolean;
	usedBytes: number;
	createdAt: string | null;
};

async function adminAccount(client: JmapClient) {
	const session = await client.session();
	if (!session.adminAccountId) {
		throw new JmapError(
			"forbidden",
			"The configured account cannot manage the mail server",
			403,
		);
	}
	return session.adminAccountId;
}

const stripDot = (value: string) => value.replace(/\.$/, "");

function purposeOf(name: string, type: string, value: string, domain: string) {
	if (type === "MX") return { purpose: "Receive mail", required: true };
	if (name.includes("._domainkey."))
		return { purpose: "DKIM signature", required: true };
	if (name.startsWith("_dmarc."))
		return { purpose: "DMARC policy", required: true };
	if (type === "TXT" && value.startsWith("v=spf1")) {
		return { purpose: "SPF", required: name === domain };
	}
	if (name.startsWith("_mta-sts.") || name.startsWith("mta-sts.")) {
		return { purpose: "MTA-STS", required: false };
	}
	if (name.startsWith("_smtp._tls."))
		return { purpose: "TLS reporting", required: false };
	if (
		type === "SRV" ||
		name.startsWith("auto") ||
		name.includes("ua-auto-config")
	) {
		return { purpose: "Client autoconfig", required: false };
	}
	return { purpose: "Other", required: false };
}

/** Parses the zone file Stalwart generates for a domain into flat records. */
export function parseZone(zone: string, domain: string): DnsRecord[] {
	// Join multi-line "( ... )" values into a single logical line.
	const lines: string[] = [];
	let buffer: string | null = null;
	for (const raw of zone.split("\n")) {
		const line = raw.trim();
		if (!line) continue;
		if (buffer !== null) {
			if (line === ")") {
				lines.push(buffer);
				buffer = null;
			} else buffer += ` ${line}`;
		} else if (line.endsWith("(")) buffer = line.slice(0, -1).trim();
		else lines.push(line);
	}

	const records: DnsRecord[] = [];
	for (const line of lines) {
		const match = line.match(/^(\S+)\s+IN\s+(MX|TXT|CNAME|SRV|A|AAAA)\s+(.+)$/);
		if (!match) continue;
		const name = stripDot(match[1] as string);
		const type = match[2] as DnsRecord["type"];
		let value = (match[3] as string).trim();
		let priority: number | null = null;

		if (type === "TXT") {
			value = [...value.matchAll(/"((?:[^"\\]|\\.)*)"/g)]
				.map((m) => m[1])
				.join("");
		} else if (type === "MX") {
			const [prio, target] = value.split(/\s+/);
			priority = Number(prio);
			value = stripDot(target ?? "");
		} else if (type === "SRV") {
			const parts = value.split(/\s+/);
			priority = Number(parts[0]);
			value = `${parts[1]} ${parts[2]} ${stripDot(parts[3] ?? "")}`;
		} else value = stripDot(value);

		const host =
			name === domain
				? "@"
				: name.endsWith(`.${domain}`)
					? name.slice(0, -domain.length - 1)
					: name;
		records.push({
			name,
			host,
			type,
			value,
			priority,
			...purposeOf(name, type, value, domain),
		});
	}

	const order = ["Receive mail", "SPF", "DKIM signature", "DMARC policy"];
	return records.sort((a, b) => {
		if (a.required !== b.required) return a.required ? -1 : 1;
		const ia = order.indexOf(a.purpose);
		const ib = order.indexOf(b.purpose);
		return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
	});
}

function toDomain(raw: Record<string, any>): Domain {
	const records = parseZone(String(raw.dnsZoneFile ?? ""), raw.name);
	return {
		id: raw.id,
		name: raw.name,
		enabled: raw.enable !== false,
		catchAllAddress: raw.catchAllAddress ?? null,
		createdAt: raw.createdAt ?? null,
		mailHost: records.find((r) => r.type === "MX")?.value ?? null,
		records,
	};
}

export async function listDomains(client: JmapClient): Promise<Domain[]> {
	const accountId = await adminAccount(client);
	const result = await client.request(
		[
			[
				"x:Domain/get",
				{
					accountId,
					ids: null,
					properties: [
						"name",
						"enable",
						"catchAllAddress",
						"createdAt",
						"dnsZoneFile",
					],
				},
				"d",
			],
		],
		USING,
	);
	return ((result.get("d")?.list ?? []) as Record<string, any>[])
		.map(toDomain)
		.sort((a, b) => a.name.localeCompare(b.name));
}

export async function createDomain(
	client: JmapClient,
	name: string,
): Promise<string> {
	const accountId = await adminAccount(client);
	const result = await client.request(
		[
			[
				"x:Domain/set",
				{ accountId, create: { d: { name: name.toLowerCase() } } },
				"c",
			],
		],
		USING,
	);
	assertSet(result.get("c"), "Add domain");
	return result.get("c")?.created?.d?.id as string;
}

export async function deleteDomain(client: JmapClient, id: string) {
	const accountId = await adminAccount(client);
	// The server refuses to remove a domain that still has signing keys.
	const keys = await client.request(
		[
			[
				"x:DkimSignature/get",
				{ accountId, ids: null, properties: ["domainId"] },
				"k",
			],
		],
		USING,
	);
	const linked = (
		(keys.get("k")?.list ?? []) as { id: string; domainId: string }[]
	)
		.filter((key) => key.domainId === id)
		.map((key) => key.id);
	if (linked.length) {
		const removed = await client.request(
			[["x:DkimSignature/set", { accountId, destroy: linked }, "d"]],
			USING,
		);
		assertSet(removed.get("d"), "Remove domain");
	}
	const result = await client.request(
		[["x:Domain/set", { accountId, destroy: [id] }, "d"]],
		USING,
	);
	assertSet(result.get("d"), "Remove domain");
}

export async function setCatchAll(
	client: JmapClient,
	domainId: string,
	address: string | null,
) {
	const accountId = await adminAccount(client);
	const result = await client.request(
		[
			[
				"x:Domain/set",
				{ accountId, update: { [domainId]: { catchAllAddress: address } } },
				"u",
			],
		],
		USING,
	);
	assertSet(result.get("u"), "Catch-all");
}

function toAccount(raw: Record<string, any>): MailAccount {
	const aliases = Object.values((raw.aliases ?? {}) as Record<string, any>).map(
		(a) => ({
			name: String(a.name),
			domainId: String(a.domainId),
			enabled: a.enable !== false,
		}),
	);
	return {
		id: raw.id,
		name: raw.name,
		domainId: raw.domainId,
		email: raw.emailAddress,
		description: raw.description ?? null,
		aliases,
		admin: raw.roles?.["@type"] === "Admin",
		usedBytes: raw.usedDiskQuota ?? 0,
		createdAt: raw.createdAt ?? null,
	};
}

export async function listAccounts(client: JmapClient): Promise<MailAccount[]> {
	const accountId = await adminAccount(client);
	const result = await client.request(
		[["x:Account/get", { accountId, ids: null }, "a"]],
		USING,
	);
	return ((result.get("a")?.list ?? []) as Record<string, any>[])
		.filter((a) => a["@type"] === "User")
		.map(toAccount);
}

export async function createAccount(
	client: JmapClient,
	input: {
		name: string;
		domainId: string;
		displayName: string;
		password: string;
		/** Storage limit in bytes. */
		quotaBytes?: number;
	},
): Promise<string> {
	const accountId = await adminAccount(client);
	const result = await client.request(
		[
			[
				"x:Account/set",
				{
					accountId,
					create: {
						a: {
							"@type": "User",
							name: input.name.toLowerCase(),
							domainId: input.domainId,
							description: input.displayName,
							credentials: {
								"0": { "@type": "Password", secret: input.password },
							},
							roles: { "@type": "User" },
							...(input.quotaBytes
								? { quotas: { maxDiskQuota: input.quotaBytes } }
								: {}),
						},
					},
				},
				"c",
			],
		],
		USING,
	);
	assertSet(result.get("c"), "Create address");
	return result.get("c")?.created?.a?.id as string;
}

export async function deleteAccount(client: JmapClient, id: string) {
	const accountId = await adminAccount(client);
	const result = await client.request(
		[["x:Account/set", { accountId, destroy: [id] }, "d"]],
		USING,
	);
	assertSet(result.get("d"), "Delete address");
}

export async function setAliases(
	client: JmapClient,
	id: string,
	aliases: { name: string; domainId: string }[],
) {
	const accountId = await adminAccount(client);
	const value = Object.fromEntries(
		aliases.map((alias, index) => [
			String(index),
			{
				name: alias.name.toLowerCase(),
				domainId: alias.domainId,
				enable: true,
			},
		]),
	);
	const result = await client.request(
		[
			[
				"x:Account/set",
				{ accountId, update: { [id]: { aliases: value } } },
				"u",
			],
		],
		USING,
	);
	assertSet(result.get("u"), "Update aliases");
}

export async function setDisplayName(
	client: JmapClient,
	id: string,
	displayName: string,
) {
	const accountId = await adminAccount(client);
	const result = await client.request(
		[
			[
				"x:Account/set",
				{ accountId, update: { [id]: { description: displayName } } },
				"u",
			],
		],
		USING,
	);
	assertSet(result.get("u"), "Rename address");
}

import type { DnsRecord } from "@mail/jmap/admin";
import { z } from "zod";

import {
	type CloudflareApplied,
	type CloudflareFailure,
	type CloudflarePreview,
	type CloudflareProblem,
	planZone,
	servedValue,
	type ZoneChange,
	type ZonePlan,
	type ZoneRecord,
} from "./auto-setup";
import { PRODUCT } from "./plans";
import { txtData } from "./zone-file";

/**
 * Cloudflare's page for creating an API token, filled in with what Atto needs
 * and named after the domain. The customer only picks the zone. Finding the
 * zone by name takes Zone Read, and turning Email Routing off Zone Settings.
 */
export function cloudflareKeyUrl(domainName: string): string {
	const permissions = JSON.stringify([
		{ key: "zone", type: "read" },
		{ key: "dns", type: "edit" },
		{ key: "zone_settings", type: "edit" },
	]);
	const params = [
		["permissionGroupKeys", permissions],
		["accountId", "*"],
		["zoneId", "all"],
		["name", `Atto · ${domainName}`],
	]
		.map(([key, value]) => `${key}=${encodeURIComponent(value ?? "")}`)
		.join("&");
	return `https://dash.cloudflare.com/profile/api-tokens?${params}`;
}

/** Each call to Cloudflare gets this long to answer. */
const TIMEOUT_MS = 10_000;
/** Paging stops here, so a wrong page count cannot loop forever. */
const MAX_PAGES = 50;

const envelope = z.object({
	success: z.boolean(),
	errors: z.array(z.object({ message: z.string() })).default([]),
	result: z.unknown(),
	result_info: z.object({ total_pages: z.number() }).partial().nullish(),
});

const zoneSchema = z.object({ id: z.string(), name: z.string() });
type Zone = z.infer<typeof zoneSchema>;

const recordSchema = z
	.object({
		id: z.string(),
		type: z.string(),
		name: z.string(),
		content: z.string(),
		priority: z.number().nullish(),
		locked: z.boolean().nullish(),
		meta: z
			.object({
				read_only: z.boolean().nullish(),
				email_routing: z.boolean().nullish(),
			})
			.nullish(),
	})
	.transform((record): ZoneRecord => {
		const found: ZoneRecord = {
			id: record.id,
			type: record.type.toUpperCase(),
			name: record.name.toLowerCase().replace(/\.$/, ""),
			content: record.content,
			priority: record.priority ?? null,
			locked: Boolean(
				record.locked || record.meta?.read_only || record.meta?.email_routing,
			),
		};
		// Cloudflare keeps TXT content as quoted strings; show it as DNS serves it.
		return { ...found, content: servedValue(found) };
	});

/** Why Cloudflare gave no result: its HTTP status (0 for none) and message. */
type Refusal = { ok: false; status: number; message: string };
type Answer =
	| { ok: true; result: unknown; pages: number | undefined }
	| Refusal;

/**
 * Calls to Cloudflare's API with the customer's key. The key goes in the
 * Authorization header to `api` and nowhere else: redirects are refused.
 */
function client(api: string, key: string) {
	async function call(
		method: "GET" | "POST" | "DELETE",
		path: string,
		body?: object,
	): Promise<Answer> {
		let response: Response;
		try {
			response = await fetch(`${api}${path}`, {
				method,
				headers: {
					Authorization: `Bearer ${key}`,
					...(body && { "Content-Type": "application/json" }),
				},
				body: body && JSON.stringify(body),
				redirect: "error",
				signal: AbortSignal.timeout(TIMEOUT_MS),
			});
		} catch (error) {
			const timedOut = (error as Error).name === "TimeoutError";
			return {
				ok: false,
				status: 0,
				message: timedOut
					? "Cloudflare did not answer in time. Try again in a minute."
					: `${PRODUCT} could not reach Cloudflare. Try again in a minute.`,
			};
		}
		const parsed = envelope.safeParse(await response.json().catch(() => null));
		if (!parsed.success)
			return {
				ok: false,
				status: response.status,
				message: `Cloudflare answered ${response.status} in a form ${PRODUCT} did not expect.`,
			};
		const { success, errors, result, result_info } = parsed.data;
		if (!response.ok || !success)
			return {
				ok: false,
				status: response.status,
				message:
					errors.map((error) => error.message).join(" ") ||
					`Cloudflare answered ${response.status}.`,
			};
		return { ok: true, result, pages: result_info?.total_pages };
	}

	/** Every page of a list Cloudflare pages. */
	async function list<T>(
		path: string,
		perPage: number,
		item: z.ZodType<T>,
	): Promise<{ ok: true; items: T[] } | Refusal> {
		const items: T[] = [];
		const separator = path.includes("?") ? "&" : "?";
		for (let page = 1; page <= MAX_PAGES; page++) {
			const answer = await call(
				"GET",
				`${path}${separator}page=${page}&per_page=${perPage}`,
			);
			if (!answer.ok) return answer;
			const parsed = z.array(item).safeParse(answer.result);
			if (!parsed.success)
				return {
					ok: false,
					status: 200,
					message: `Cloudflare listed ${path} in a form ${PRODUCT} did not expect.`,
				};
			items.push(...parsed.data);
			const more =
				answer.pages === undefined
					? parsed.data.length === perPage
					: page < answer.pages;
			if (!more) break;
		}
		return { ok: true, items };
	}

	return { call, list };
}

type Client = ReturnType<typeof client>;

const fail = (
	problem: CloudflareProblem,
	message: string,
): CloudflareFailure => ({
	ok: false,
	problem,
	message,
});

const KEY_INVALID = fail(
	"key-invalid",
	"Cloudflare did not accept this token. Copy it again, or create a new one, and paste it here.",
);

/** Cloudflare refused a call: the key itself (401) or what it may do (403). */
const refused = (
	answer: Refusal,
	forbidden: CloudflareFailure,
): CloudflareFailure =>
	answer.status === 401
		? KEY_INVALID
		: answer.status === 403
			? forbidden
			: fail("cloudflare", answer.message);

const inside = (name: string, domainName: string) =>
	name === domainName || name.endsWith(`.${domainName}`);

type Connected = { ok: true; zone: Zone; records: ZoneRecord[] };

/** The zone's records, with paging. */
async function readRecords(
	cloudflare: Client,
	zone: Zone,
): Promise<Connected | CloudflareFailure> {
	const records = await cloudflare.list(
		`/zones/${zone.id}/dns_records`,
		500,
		recordSchema,
	);
	if (!records.ok)
		return refused(
			records,
			fail(
				"dns-permission",
				`This token cannot read the DNS records of ${zone.name}. Create a token that can edit DNS for it and paste it here.`,
			),
		);
	return { ok: true, zone, records: records.items };
}

/**
 * Checks the key, finds the zone holding the domain (the longest zone name
 * the domain is inside: example.com for mail.example.com) and reads it.
 */
async function connect(
	cloudflare: Client,
	domainName: string,
): Promise<Connected | CloudflareFailure> {
	const verified = await cloudflare.call("GET", "/user/tokens/verify");
	if (!verified.ok)
		return verified.status === 400 ||
			verified.status === 401 ||
			verified.status === 403
			? KEY_INVALID
			: fail("cloudflare", verified.message);
	const status = z.object({ status: z.string() }).safeParse(verified.result);
	if (status.success && status.data.status !== "active")
		return fail(
			"key-invalid",
			`Cloudflare says this token is ${status.data.status}. Create a new one and paste it here.`,
		);

	const zoneMissing = fail(
		"zone-missing",
		`This token cannot see the Cloudflare zone that holds ${domainName}. Create a token that includes it, or all zones, and paste it here.`,
	);
	const zones = await cloudflare.list("/zones?status=active", 50, zoneSchema);
	if (!zones.ok) return refused(zones, zoneMissing);
	const zone = zones.items
		.filter((candidate) => inside(domainName, candidate.name.toLowerCase()))
		.sort((a, b) => b.name.length - a.name.length)[0];
	if (!zone) return zoneMissing;
	return readRecords(cloudflare, zone);
}

/** Email Routing holds records in the way, and only turning it off releases them. */
const routingInTheWay = (plan: ZonePlan) =>
	plan.changes.some((change) => change.op === "remove" && change.record.locked);

const routingPermission = (domainName: string, zone: string) =>
	fail(
		"email-routing-permission",
		`Cloudflare Email Routing handles mail for ${domainName}, and this token cannot turn it off. In Cloudflare, open Email Routing for ${zone}, go to Settings and choose Disable Email Routing, then try again.`,
	);

/**
 * Turning Email Routing off is one switch for the whole zone. When it also
 * holds records outside the domain (the parent domain's mail, say), turning
 * it off would change those too, so Atto leaves it to the customer.
 */
function routingElsewhere(
	connected: Connected,
	domainName: string,
): CloudflareFailure | null {
	const elsewhere = connected.records.some(
		(record) => record.locked && !inside(record.name, domainName),
	);
	return elsewhere
		? fail(
				"email-routing-permission",
				`Cloudflare Email Routing handles mail for ${domainName} and for other names in ${connected.zone.name}, so ${PRODUCT} will not turn it off. In Cloudflare, open Email Routing for ${connected.zone.name} and stop it handling ${domainName}, then try again.`,
			)
		: null;
}

/** Reads the zone holding the domain and plans the changes. Changes nothing. */
export async function previewCloudflare(
	api: string,
	key: string,
	domainName: string,
	expected: DnsRecord[],
): Promise<CloudflarePreview> {
	const cloudflare = client(api, key);
	const connected = await connect(cloudflare, domainName);
	if (!connected.ok) return connected;
	const plan = planZone(expected, connected.records);
	const emailRouting = routingInTheWay(plan);
	if (emailRouting) {
		const elsewhere = routingElsewhere(connected, domainName);
		if (elsewhere) return elsewhere;
		// Reading Email Routing's settings takes the permission turning it off
		// does, so a key without it is caught before the customer confirms.
		const settings = await cloudflare.call(
			"GET",
			`/zones/${connected.zone.id}/email/routing`,
		);
		if (!settings.ok && settings.status === 403)
			return routingPermission(domainName, connected.zone.name);
	}
	return { ok: true, zone: connected.zone.name, emailRouting, plan };
}

/** A record as Cloudflare's API creates it: automatic TTL, never proxied. */
function recordBody(record: DnsRecord) {
	const common = {
		type: record.type,
		name: record.name,
		ttl: 1,
		comment: `${PRODUCT}: ${record.purpose}`,
	};
	switch (record.type) {
		case "TXT":
			return { ...common, content: txtData(record.value) };
		case "MX":
			return {
				...common,
				content: record.value,
				priority: record.priority ?? 10,
			};
		case "CNAME":
		case "A":
			return { ...common, content: record.value, proxied: false };
		case "SRV": {
			const [weight, port, target] = record.value.split(" ");
			return {
				...common,
				data: {
					priority: record.priority ?? 0,
					weight: Number(weight),
					port: Number(port),
					target,
				},
			};
		}
	}
}

/**
 * Plans again from the zone as it is now and applies it: Email Routing off
 * when it holds the domain's mail, removals, then additions. Running it twice
 * changes nothing the second time.
 */
export async function applyCloudflare(
	api: string,
	key: string,
	domainName: string,
	expected: DnsRecord[],
): Promise<CloudflareApplied> {
	const cloudflare = client(api, key);
	let connected = await connect(cloudflare, domainName);
	if (!connected.ok) return connected;
	let plan = planZone(expected, connected.records);
	let applied = 0;

	const routingOff = routingInTheWay(plan);
	if (routingOff) {
		const elsewhere = routingElsewhere(connected, domainName);
		if (elsewhere) return elsewhere;
		const off = await cloudflare.call(
			"DELETE",
			`/zones/${connected.zone.id}/email/routing/dns`,
		);
		if (!off.ok)
			return refused(off, routingPermission(domainName, connected.zone.name));
		applied++;
		connected = await readRecords(cloudflare, connected.zone);
		if (!connected.ok) return connected;
		plan = planZone(expected, connected.records);
	}

	const zonePath = `/zones/${connected.zone.id}/dns_records`;
	const failed: { change: ZoneChange; message: string }[] = [];
	for (const change of plan.changes) {
		const answer =
			change.op === "remove"
				? await cloudflare.call("DELETE", `${zonePath}/${change.record.id}`)
				: await cloudflare.call("POST", zonePath, recordBody(change.record));
		if (answer.ok) applied++;
		else if (answer.status === 401 || answer.status === 403)
			return refused(
				answer,
				fail(
					"dns-permission",
					`This token can read the DNS records of ${connected.zone.name} but cannot change them. Create a token that can edit DNS and paste it here.${routingOff ? " Email Routing is already off." : ""}`,
				),
			);
		else failed.push({ change, message: answer.message });
	}
	return { ok: true, applied, failed };
}

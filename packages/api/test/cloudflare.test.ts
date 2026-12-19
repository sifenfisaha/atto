import { afterEach, describe, expect, test } from "bun:test";

import type { DnsRecord } from "@mail/jmap/admin";

import {
	applyCloudflare,
	cloudflareKeyUrl,
	previewCloudflare,
} from "../src/cloudflare";
import {
	type FakeCloudflare,
	type FakeRecord,
	type Seed,
	seedRecords,
	startFakeCloudflare,
	TOKENS,
} from "./fake-cloudflare";

/** Longer than one TXT string, so it goes to Cloudflare in two. */
const RSA_DKIM = `v=DKIM1; k=rsa; h=sha256; p=${"A".repeat(300)}`;

const want = (
	name: string,
	type: DnsRecord["type"],
	value: string,
	purpose: string,
	priority: number | null = null,
): DnsRecord => ({
	name,
	host: "",
	type,
	value,
	priority,
	purpose,
	required: true,
});

/** What the DNS step asks a domain to publish. */
const mailRecords = (domain: string): DnsRecord[] => [
	want(`mx.${domain}`, "A", "Your server's IP address", "Mail server address"),
	want(domain, "MX", "mx.seefun.dev", "Receive mail", 10),
	want(domain, "TXT", "v=spf1 include:seefun.dev -all", "SPF"),
	want(
		`_dmarc.${domain}`,
		"TXT",
		`v=DMARC1; p=reject; rua=mailto:postmaster@${domain}`,
		"DMARC policy",
	),
	want(`v1-rsa._domainkey.${domain}`, "TXT", RSA_DKIM, "DKIM signature"),
	want(
		`abc._domainkey.${domain}`,
		"CNAME",
		"abc.dkim.amazonses.com",
		"DKIM signature (Amazon SES)",
	),
];

let fake: FakeCloudflare;
afterEach(() => fake?.stop());

/** A stand-in with pages of two, so every list Atto reads is paged. */
function start(zone = "example.com", seed: Seed = "empty", domain = zone) {
	fake = startFakeCloudflare({ maxPerPage: 2 });
	fake.addZone(zone, seed, domain);
	return fake.zone(zone);
}

const writes = () =>
	fake.requests.filter((request) => request.method !== "GET");

/** The zone's records as `type name content`, sorted, for comparing states. */
const snapshot = (records: FakeRecord[]) =>
	records.map((r) => `${r.type} ${r.name} ${r.content}`).sort();

describe("Cloudflare with a Google Workspace zone", () => {
	test("preview lists what goes and what comes, and changes nothing", async () => {
		const zone = start("example.com", "google");
		const before = snapshot(zone.records);
		const preview = await previewCloudflare(
			fake.url,
			TOKENS.full,
			"example.com",
			mailRecords("example.com"),
		);
		if (!preview.ok) throw new Error(preview.message);
		expect(preview.zone).toBe("example.com");
		expect(preview.emailRouting).toBe(false);
		expect(
			preview.plan.changes.map((c) =>
				c.op === "remove"
					? `remove ${c.record.type} ${c.record.content}`
					: `add ${c.record.type} ${c.record.name}`,
			),
		).toEqual([
			"remove MX aspmx.l.google.com",
			"remove MX alt1.aspmx.l.google.com",
			"remove MX alt2.aspmx.l.google.com",
			"remove MX alt3.aspmx.l.google.com",
			"remove MX alt4.aspmx.l.google.com",
			'remove TXT "v=spf1 include:_spf.google.com ~all"',
			'remove TXT "v=DMARC1; p=none; rua=mailto:dmarc@example.com"',
			"add MX example.com",
			"add TXT example.com",
			"add TXT _dmarc.example.com",
			"add TXT v1-rsa._domainkey.example.com",
			"add CNAME abc._domainkey.example.com",
		]);
		expect(writes()).toEqual([]);
		expect(snapshot(zone.records)).toEqual(before);
	});

	test("apply replaces Google's mail records, leaves the rest, and a second apply changes nothing", async () => {
		const zone = start("example.com", "google");
		zone.records.push(
			...seedRecords("google", "shop.example.com").filter(
				(r) => r.type === "MX",
			),
		);
		// The website, a site verification and another name's mail are not Atto's.
		const untouched = structuredClone(
			zone.records.filter(
				(r) =>
					r.type === "A" ||
					(r.name !== "example.com" && r.name !== "_dmarc.example.com") ||
					r.content.includes("google-site-verification"),
			),
		);
		expect(untouched.length).toBe(8);

		const applied = await applyCloudflare(
			fake.url,
			TOKENS.full,
			"example.com",
			mailRecords("example.com"),
		);
		expect(applied).toEqual({ ok: true, applied: 12, failed: [] });

		for (const record of untouched) expect(zone.records).toContainEqual(record);
		const mail = zone.records.filter((r) => r.comment !== null);
		expect(
			mail.map((r) => ({
				type: r.type,
				name: r.name,
				content: r.content,
				priority: r.priority,
				proxied: r.proxied,
				ttl: r.ttl,
				comment: r.comment,
			})),
		).toEqual([
			{
				type: "MX",
				name: "example.com",
				content: "mx.seefun.dev",
				priority: 10,
				proxied: false,
				ttl: 1,
				comment: "Atto: Receive mail",
			},
			{
				type: "TXT",
				name: "example.com",
				content: '"v=spf1 include:seefun.dev -all"',
				priority: undefined,
				proxied: false,
				ttl: 1,
				comment: "Atto: SPF",
			},
			{
				type: "TXT",
				name: "_dmarc.example.com",
				content: '"v=DMARC1; p=reject; rua=mailto:postmaster@example.com"',
				priority: undefined,
				proxied: false,
				ttl: 1,
				comment: "Atto: DMARC policy",
			},
			{
				type: "TXT",
				name: "v1-rsa._domainkey.example.com",
				content: `"${RSA_DKIM.slice(0, 255)}" "${RSA_DKIM.slice(255)}"`,
				priority: undefined,
				proxied: false,
				ttl: 1,
				comment: "Atto: DKIM signature",
			},
			{
				type: "CNAME",
				name: "abc._domainkey.example.com",
				content: "abc.dkim.amazonses.com",
				priority: undefined,
				proxied: false,
				ttl: 1,
				comment: "Atto: DKIM signature (Amazon SES)",
			},
		]);
		expect(
			zone.records.filter(
				(r) => r.name === "example.com" && r.content.includes("google.com"),
			),
		).toEqual([]);

		const after = snapshot(zone.records);
		const writesBefore = writes().length;
		const again = await applyCloudflare(
			fake.url,
			TOKENS.full,
			"example.com",
			mailRecords("example.com"),
		);
		expect(again).toEqual({ ok: true, applied: 0, failed: [] });
		expect(writes().length).toBe(writesBefore);
		expect(snapshot(zone.records)).toEqual(after);
	});
});

describe("Cloudflare with Email Routing on", () => {
	test("preview says Email Routing goes off and lists its locked records", async () => {
		start("example.com", "email-routing");
		const preview = await previewCloudflare(
			fake.url,
			TOKENS.full,
			"example.com",
			mailRecords("example.com"),
		);
		if (!preview.ok) throw new Error(preview.message);
		expect(preview.emailRouting).toBe(true);
		const removals = preview.plan.changes.filter((c) => c.op === "remove");
		expect(removals.map((c) => [c.record.content, c.record.locked])).toEqual([
			["route2.mx.cloudflare.net", true],
			["route1.mx.cloudflare.net", true],
			["route3.mx.cloudflare.net", true],
			['"v=spf1 include:_spf.mx.cloudflare.net ~all"', true],
		]);
		expect(writes()).toEqual([]);
	});

	test("apply turns Email Routing off first, then adds, and a second apply changes nothing", async () => {
		const zone = start("example.com", "email-routing");
		const applied = await applyCloudflare(
			fake.url,
			TOKENS.full,
			"example.com",
			mailRecords("example.com"),
		);
		// Email Routing off, then the five records: turning it off removed its own.
		expect(applied).toEqual({ ok: true, applied: 6, failed: [] });
		expect(zone.emailRouting).toBe(false);
		expect(writes()[0]).toEqual({
			method: "DELETE",
			path: `/client/v4/zones/${zone.id}/email/routing/dns`,
		});
		expect(snapshot(zone.records)).toEqual(
			[
				"A example.com 192.0.2.10",
				"CNAME www.example.com example.com",
				"MX example.com mx.seefun.dev",
				'TXT example.com "v=spf1 include:seefun.dev -all"',
				'TXT _dmarc.example.com "v=DMARC1; p=reject; rua=mailto:postmaster@example.com"',
				`TXT v1-rsa._domainkey.example.com "${RSA_DKIM.slice(0, 255)}" "${RSA_DKIM.slice(255)}"`,
				"CNAME abc._domainkey.example.com abc.dkim.amazonses.com",
			].sort(),
		);

		const again = await applyCloudflare(
			fake.url,
			TOKENS.full,
			"example.com",
			mailRecords("example.com"),
		);
		expect(again).toEqual({ ok: true, applied: 0, failed: [] });
	});

	test("a token that cannot turn Email Routing off is told where to do it, before and at apply", async () => {
		const zone = start("example.com", "email-routing");
		const before = snapshot(zone.records);
		for (const run of [previewCloudflare, applyCloudflare]) {
			const result = await run(
				fake.url,
				TOKENS.dnsOnly,
				"example.com",
				mailRecords("example.com"),
			);
			expect(result).toMatchObject({
				ok: false,
				problem: "email-routing-permission",
			});
			if (!result.ok) expect(result.message).toContain("Disable Email Routing");
		}
		expect(writes().filter((w) => w.path.includes("dns_records"))).toEqual([]);
		expect(snapshot(zone.records)).toEqual(before);
		expect(zone.emailRouting).toBe(true);
	});

	test("Email Routing that also holds the parent domain's mail is left on", async () => {
		const zone = start("seefun.dev", "email-routing");
		zone.records.push(...seedRecords("email-routing", "cfk-x.seefun.dev"));
		const before = snapshot(zone.records);
		for (const run of [previewCloudflare, applyCloudflare]) {
			const result = await run(
				fake.url,
				TOKENS.full,
				"cfk-x.seefun.dev",
				mailRecords("cfk-x.seefun.dev"),
			);
			expect(result).toMatchObject({
				ok: false,
				problem: "email-routing-permission",
			});
		}
		expect(writes()).toEqual([]);
		expect(snapshot(zone.records)).toEqual(before);
	});

	test("a record still locked after Email Routing is off fails alone, with Cloudflare's message", async () => {
		const zone = start("example.com");
		zone.records.push({
			id: "stuck",
			type: "MX",
			name: "example.com",
			content: "route1.mx.cloudflare.net",
			priority: 5,
			proxied: false,
			ttl: 1,
			comment: null,
			meta: { read_only: true },
		});
		const applied = await applyCloudflare(
			fake.url,
			TOKENS.full,
			"example.com",
			mailRecords("example.com"),
		);
		if (!applied.ok) throw new Error(applied.message);
		expect(applied.applied).toBe(6);
		expect(applied.failed).toEqual([
			{
				change: expect.objectContaining({
					op: "remove",
					record: expect.objectContaining({ id: "stuck" }),
				}),
				message:
					"This record is managed by Email Routing.  Disable Email Routing to modify/remove this record.",
			},
		]);
		expect(zone.records.map((r) => r.content)).toContain("mx.seefun.dev");
	});
});

describe("Cloudflare zones and keys", () => {
	test("a subdomain is set in its parent zone, and the parent's own records stay", async () => {
		fake = startFakeCloudflare({ maxPerPage: 2 });
		fake.addZone("aaa.dev");
		fake.addZone("fun.dev");
		fake.addZone("un.dev");
		const zone = fake.addZone("seefun.dev", "google");
		const parent = structuredClone(zone.records);
		const expected = mailRecords("cfk-x.seefun.dev");

		const preview = await previewCloudflare(
			fake.url,
			TOKENS.full,
			"cfk-x.seefun.dev",
			expected,
		);
		if (!preview.ok) throw new Error(preview.message);
		expect(preview.zone).toBe("seefun.dev");
		expect(preview.plan.changes.every((c) => c.op === "add")).toBe(true);

		const applied = await applyCloudflare(
			fake.url,
			TOKENS.full,
			"cfk-x.seefun.dev",
			expected,
		);
		expect(applied).toEqual({ ok: true, applied: 5, failed: [] });
		for (const record of parent) expect(zone.records).toContainEqual(record);
		expect(
			zone.records
				.filter((r) => !parent.some((p) => p.id === r.id))
				.every(
					(r) =>
						r.name.endsWith(".cfk-x.seefun.dev") ||
						r.name === "cfk-x.seefun.dev",
				),
		).toBe(true);
	});

	test("the longest zone holding the domain wins", async () => {
		fake = startFakeCloudflare({ maxPerPage: 2 });
		fake.addZone("seefun.dev");
		fake.addZone("cfk-x.seefun.dev");
		const preview = await previewCloudflare(
			fake.url,
			TOKENS.full,
			"cfk-x.seefun.dev",
			mailRecords("cfk-x.seefun.dev"),
		);
		expect(preview).toMatchObject({ ok: true, zone: "cfk-x.seefun.dev" });
	});

	test("a domain in no zone the token can see is zone-missing", async () => {
		start("example.com", "google");
		fake.addZone("le.org");
		for (const [token, domain] of [
			[TOKENS.full, "example.org"],
			[TOKENS.noZone, "example.com"],
		] as const) {
			const preview = await previewCloudflare(
				fake.url,
				token,
				domain,
				mailRecords(domain),
			);
			expect(preview).toMatchObject({ ok: false, problem: "zone-missing" });
			if (!preview.ok) expect(preview.message).toContain(domain);
		}
		expect(writes()).toEqual([]);
	});

	test("a token Cloudflare did not issue is key-invalid, and no more is asked", async () => {
		start("example.com", "google");
		for (const run of [previewCloudflare, applyCloudflare]) {
			const result = await run(
				fake.url,
				TOKENS.invalid,
				"example.com",
				mailRecords("example.com"),
			);
			expect(result).toMatchObject({ ok: false, problem: "key-invalid" });
			expect(JSON.stringify(result)).not.toContain(TOKENS.invalid);
		}
		expect(fake.requests.map((r) => r.path)).toEqual([
			"/client/v4/user/tokens/verify",
			"/client/v4/user/tokens/verify",
		]);
	});

	test("a token that can read DNS but not edit it previews, then gets dns-permission", async () => {
		const zone = start("example.com", "google");
		const before = snapshot(zone.records);
		const preview = await previewCloudflare(
			fake.url,
			TOKENS.dnsRead,
			"example.com",
			mailRecords("example.com"),
		);
		expect(preview.ok).toBe(true);
		const applied = await applyCloudflare(
			fake.url,
			TOKENS.dnsRead,
			"example.com",
			mailRecords("example.com"),
		);
		expect(applied).toMatchObject({ ok: false, problem: "dns-permission" });
		expect(snapshot(zone.records)).toEqual(before);
	});

	test("Cloudflare's own message comes back when it fails for another reason", async () => {
		const down = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			fetch: () =>
				Response.json(
					{
						success: false,
						errors: [
							{ code: 10001, message: "Service unavailable, try later" },
						],
						messages: [],
						result: null,
					},
					{ status: 503 },
				),
		});
		try {
			const preview = await previewCloudflare(
				`http://127.0.0.1:${down.port}/client/v4`,
				TOKENS.full,
				"example.com",
				mailRecords("example.com"),
			);
			expect(preview).toEqual({
				ok: false,
				problem: "cloudflare",
				message: "Service unavailable, try later",
			});
		} finally {
			down.stop(true);
		}
	});

	test("an API that does not answer is a cloudflare problem", async () => {
		fake = startFakeCloudflare();
		const url = fake.url;
		fake.stop();
		const preview = await previewCloudflare(
			url,
			TOKENS.full,
			"example.com",
			mailRecords("example.com"),
		);
		expect(preview).toMatchObject({ ok: false, problem: "cloudflare" });
		expect(JSON.stringify(preview)).not.toContain(TOKENS.full);
	});

	test("the token page asks to read zones, edit DNS and edit the zone settings Email Routing needs", () => {
		const url = new URL(cloudflareKeyUrl("example.com"));
		expect(url.origin + url.pathname).toBe(
			"https://dash.cloudflare.com/profile/api-tokens",
		);
		expect(
			JSON.parse(url.searchParams.get("permissionGroupKeys") ?? ""),
		).toEqual([
			{ key: "zone", type: "read" },
			{ key: "dns", type: "edit" },
			{ key: "zone_settings", type: "edit" },
		]);
		expect(url.searchParams.get("name")).toBe("Atto · example.com");
	});
});

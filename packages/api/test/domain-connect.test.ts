import {
	afterAll,
	beforeAll,
	describe,
	expect,
	type Mock,
	spyOn,
	test,
} from "bun:test";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { DnsRecord } from "@mail/jmap/admin";

import {
	connectLink,
	createDomainConnectConfig,
	type DomainConnectConfig,
	publicKeyRecords,
	TEMPLATE,
} from "../src/domain-connect";
import { network } from "../src/network";

const TEMPLATE_FILE = new URL(
	"../../../domain-connect/atto.seefun.dev.mail.json",
	import.meta.url,
);

const VERIFY_TOKEN = "0f8e3c2a9b7d4e1f8a6c5b4d3e2f1a0b";
const DKIM_TOKENS = [
	"x7kq2mzr4tnb6vcw3hdj5pyl2fsg4eao",
	"m3n4b5v6c7x2z3l4k5j6h7g2f3d4s5a6",
	"q2w3e4r5t6y7u2i3o4p5a6s7d2f3g4h5",
];

/**
 * The records production asks for once ownership is proven, as public DNS
 * shows them for seefun.dev (dig, 2026-12-19) and DEPLOYMENT.md lists them:
 * Stalwart's MX, SPF, DMARC and TLS reporting, then Amazon SES's DKIM and
 * bounce records in eu-north-1.
 */
function mailRecords(domain: string, tokens = DKIM_TOKENS): DnsRecord[] {
	const record = (
		label: string,
		type: DnsRecord["type"],
		value: string,
		priority: number | null,
		purpose: string,
		required = true,
	): DnsRecord => ({
		name: label === "@" ? domain : `${label}.${domain}`,
		host: label,
		type,
		value,
		priority,
		purpose,
		required,
	});
	return [
		record("@", "MX", "mx.seefun.dev", 10, "Receive mail"),
		record("@", "TXT", "v=spf1 mx -all", null, "SPF"),
		record(
			"_dmarc",
			"TXT",
			`v=DMARC1; p=reject; rua=mailto:postmaster@${domain}`,
			null,
			"DMARC policy",
		),
		record(
			"_smtp._tls",
			"TXT",
			`v=TLSRPTv1; rua=mailto:postmaster@${domain}`,
			null,
			"TLS reporting",
			false,
		),
		...tokens.map((token) =>
			record(
				`${token}._domainkey`,
				"CNAME",
				`${token}.dkim.amazonses.com`,
				null,
				"DKIM signature (Amazon SES)",
			),
		),
		record(
			"bounce",
			"MX",
			"feedback-smtp.eu-north-1.amazonses.com",
			10,
			"Bounces (Amazon SES)",
			false,
		),
		record(
			"bounce",
			"TXT",
			"v=spf1 include:amazonses.com -all",
			null,
			"Bounces (Amazon SES)",
			false,
		),
	];
}

/** The record production asks for until ownership is proven. */
const ownershipRecords = (domain: string): DnsRecord[] => [
	{
		name: `_atto-verify.${domain}`,
		host: "_atto-verify",
		type: "TXT",
		value: `atto-verify=${VERIFY_TOKEN}`,
		priority: null,
		purpose: "Domain ownership",
		required: true,
	},
];

const REDIRECT =
	"https://mail.seefun.dev/onboarding?step=dns&domain=dom_1(a)&connected=1";

/** Throwaway signing key, generated for this run only. */
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privatePem = keys.privateKey
	.export({ type: "pkcs8", format: "pem" })
	.toString();
const config = createDomainConnectConfig({
	DOMAIN_CONNECT_PRIVATE_KEY: privatePem.replaceAll("\n", "\\n"),
	DOMAIN_CONNECT_KEY_ID: "_dcpubkeyv1",
}) as DomainConnectConfig;

/**
 * Checks a link the way a DNS host does (spec 8.3.4): the key from the TXT
 * fragments in order of `p`, the query string without `sig` and `key` as the
 * signed input, RS256.
 */
function verifiesAsHost(url: string, txtValues: string[]): boolean {
	const pairs = url.slice(url.indexOf("?") + 1).split("&");
	const sig = pairs.find((pair) => pair.startsWith("sig="))?.slice(4) ?? "";
	const signed = pairs
		.filter((pair) => !pair.startsWith("sig=") && !pair.startsWith("key="))
		.join("&");
	const fragments = txtValues
		.map((value) =>
			Object.fromEntries(
				value.split(",").map((item) => [item[0], item.slice(2)]),
			),
		)
		.sort((a, b) => Number(a.p) - Number(b.p));
	const key = createPublicKey({
		key: Buffer.from(fragments.map((f) => f.d).join(""), "base64"),
		format: "der",
		type: "spki",
	});
	return verify(
		"sha256",
		Buffer.from(signed),
		key,
		Buffer.from(decodeURIComponent(sig), "base64"),
	);
}

/** What a DNS host writes for the link's groups, per spec 9 and 10.3. */
function applyAsHost(template: typeof TEMPLATE, url: string) {
	const params = new URL(url).searchParams;
	const domain = params.get("domain") ?? "";
	const host = params.get("host") ?? "";
	const fqdn = host ? `${host}.${domain}` : domain;
	const groups = (params.get("groupId") ?? "").split(",");
	const fill = (text: string) =>
		text.replace(/%([A-Za-z0-9_-]+)%/g, (_, name: string) =>
			name === "fqdn" ? fqdn : (params.get(name) ?? `<missing ${name}>`),
		);
	return template.records
		.filter((r) => groups.includes(r.groupId))
		.map((r) => {
			const name = r.host === "@" ? fqdn : `${fill(r.host)}.${fqdn}`;
			if (r.type === "SPFM")
				// Cloudflare: a new SPF record from the rules, ending in ~all.
				return { type: "TXT", name, value: `v=spf1 ${r.spfRules} ~all` };
			if (r.type === "TXT") return { type: "TXT", name, value: fill(r.data) };
			return {
				type: r.type,
				name,
				value: fill(r.pointsTo),
				...("priority" in r ? { priority: r.priority } : {}),
			};
		});
}

const asWritten = (records: DnsRecord[]) =>
	records.map((r) => ({
		type: r.type,
		name: r.name,
		value: r.value,
		...(r.priority === null ? {} : { priority: r.priority }),
	}));

/** SPF compared without its `all` term, which the DNS host chooses. */
const withoutAll = <T extends { value: string }>(records: T[]) =>
	records.map((r) => ({
		...r,
		value: r.value.replace(/ [-~?+]?all$/, " all"),
	}));

/** A DNS host's Domain Connect endpoints, on this machine over HTTPS. */
let standIn: ReturnType<typeof Bun.serve>;
let certDir: string;
let txtSpy: Mock<Resolver["resolveTxt"]>;
let tlsCheck: string | undefined;
const requests: string[] = [];
/** TXT values public DNS already holds at a name, or a lookup that times out. */
const published = new Map<string, string[] | "timeout">();

const settings = (port: number, overrides: Record<string, unknown> = {}) => ({
	providerId: "standin.example",
	providerName: "Stand-in DNS Inc.",
	providerDisplayName: "Stand-in DNS",
	urlSyncUX: "https://connect.standin.example/sync/",
	urlAPI: `https://127.0.0.1:${port}/api`,
	...overrides,
});

beforeAll(() => {
	certDir = mkdtempSync(join(tmpdir(), "dc-standin-"));
	const openssl = Bun.spawnSync([
		"openssl",
		"req",
		"-x509",
		"-newkey",
		"rsa:2048",
		"-nodes",
		"-days",
		"1",
		"-subj",
		"/CN=127.0.0.1",
		"-addext",
		"subjectAltName=IP:127.0.0.1",
		"-keyout",
		join(certDir, "key.pem"),
		"-out",
		join(certDir, "cert.pem"),
	]);
	if (openssl.exitCode !== 0) throw new Error(openssl.stderr.toString());
	standIn = Bun.serve({
		port: 0,
		hostname: "127.0.0.1",
		tls: {
			key: Bun.file(join(certDir, "key.pem")),
			cert: Bun.file(join(certDir, "cert.pem")),
		},
		async fetch(request) {
			const { pathname } = new URL(request.url);
			requests.push(pathname);
			const port = standIn.port as number;
			const zone = /^\/dc\/v2\/([^/]+)\/settings$/.exec(pathname)?.[1];
			switch (zone) {
				case "supported.example":
				case "cached.example":
					return Response.json(settings(port));
				case "unsupported.example":
					return Response.json(
						settings(port, { urlAPI: `https://127.0.0.1:${port}/other` }),
					);
				case "nosync.example":
					return Response.json(settings(port, { urlSyncUX: undefined }));
				case "crit.example":
					return Response.json(
						settings(port, {
							"vnd.standin.region": "eu",
							crit: ["vnd.standin.region"],
						}),
					);
				case "slow.example":
					await Bun.sleep(5000);
					return Response.json(settings(port));
				case undefined:
					break;
				default:
					return new Response("no such zone", { status: 404 });
			}
			if (
				pathname ===
				"/api/v2/domainTemplates/providers/atto.seefun.dev/services/mail"
			)
				return Response.json({ version: 1 });
			return new Response("not found", { status: 404 });
		},
	});
	const zones = new Set([
		"supported.example",
		"cached.example",
		"unsupported.example",
		"nosync.example",
		"crit.example",
		"slow.example",
		"gone.example",
		"private.example",
	]);
	txtSpy = spyOn(Resolver.prototype, "resolveTxt").mockImplementation(
		async (name: string) => {
			const values = published.get(name);
			if (values === "timeout")
				throw Object.assign(new Error(`queryTxt ETIMEOUT ${name}`), {
					code: "ETIMEOUT",
				});
			if (values) return values.map((value) => [value]);
			const zone = name.replace(/^_domainconnect\./, "");
			if (!zones.has(zone))
				throw Object.assign(new Error(`queryTxt ENOTFOUND ${name}`), {
					code: "ENOTFOUND",
				});
			return [
				["https://bad.example/not-a-prefix"],
				[`127.0.0.1:${standIn.port}/dc`],
			];
		},
	) as unknown as Mock<Resolver["resolveTxt"]>;
	// The stand-in listens on 127.0.0.1, which discovery refuses by default.
	network.allowInternal = true;
	// Trust the stand-in's self-signed certificate for this file only.
	tlsCheck = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
	process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
});

afterAll(() => {
	standIn.stop(true);
	txtSpy.mockRestore();
	network.allowInternal = false;
	if (tlsCheck === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
	else process.env.NODE_TLS_REJECT_UNAUTHORIZED = tlsCheck;
	rmSync(certDir, { recursive: true, force: true });
});

const link = (
	records: DnsRecord[],
	domainName = "supported.example",
	zone = "supported.example",
) => connectLink(config, { zone, domainName, records, redirectUri: REDIRECT });

describe("the signing key", () => {
	test("is off until both settings are set", () => {
		expect(createDomainConnectConfig({})).toBeNull();
		expect(
			createDomainConnectConfig({ DOMAIN_CONNECT_PRIVATE_KEY: privatePem }),
		).toBeNull();
		expect(
			createDomainConnectConfig({ DOMAIN_CONNECT_KEY_ID: "_dcpubkeyv1" }),
		).toBeNull();
	});

	test("reads a PEM written on one line with \\n", () => {
		expect(config.keyId).toBe("_dcpubkeyv1");
		expect(config.privateKey).toBe(privatePem);
	});

	test("refuses a value that is not an RSA key or a key label", () => {
		expect(() =>
			createDomainConnectConfig({
				DOMAIN_CONNECT_PRIVATE_KEY: "not a key",
				DOMAIN_CONNECT_KEY_ID: "_dcpubkeyv1",
			}),
		).toThrow();
		const ed = generateKeyPairSync("ed25519")
			.privateKey.export({ type: "pkcs8", format: "pem" })
			.toString();
		expect(() =>
			createDomainConnectConfig({
				DOMAIN_CONNECT_PRIVATE_KEY: ed,
				DOMAIN_CONNECT_KEY_ID: "_dcpubkeyv1",
			}),
		).toThrow();
		expect(() =>
			createDomainConnectConfig({
				DOMAIN_CONNECT_PRIVATE_KEY: privatePem,
				DOMAIN_CONNECT_KEY_ID: "_dck.atto.seefun.dev",
			}),
		).toThrow();
	});

	test("publishes as short p=,a=,d= TXT fragments of the public key", () => {
		const { name, values } = publicKeyRecords(privatePem, "_dcpubkeyv1");
		expect(name).toBe("_dcpubkeyv1.atto.seefun.dev");
		expect(values.length).toBeGreaterThan(1);
		for (const [i, value] of values.entries()) {
			expect(value).toMatch(
				new RegExp(`^p=${i + 1},a=RS256,d=[A-Za-z0-9+/=]+$`),
			);
			expect(value.length).toBeLessThanOrEqual(255);
		}
	});
});

describe("the apply link", () => {
	test("is signed so the DNS host verifies it with the published key", async () => {
		const result = await link(mailRecords("supported.example"));
		const { values } = publicKeyRecords(privatePem, config.keyId);
		expect(verifiesAsHost(result?.url ?? "", values)).toBe(true);

		const tampered = (result?.url ?? "").replace(
			DKIM_TOKENS[0] as string,
			"evil",
		);
		expect(verifiesAsHost(tampered, values)).toBe(false);
		const otherKey = generateKeyPairSync("rsa", { modulusLength: 2048 })
			.privateKey.export({ type: "pkcs8", format: "pem" })
			.toString();
		const { values: otherValues } = publicKeyRecords(otherKey, "_dcpubkeyv1");
		expect(verifiesAsHost(result?.url ?? "", otherValues)).toBe(false);
	});

	test("goes to the host's sync page with sorted, encoded parameters, then key, then sig", async () => {
		const redirect =
			"redirect_uri=https%3A%2F%2Fmail.seefun.dev%2Fonboarding%3Fstep%3Ddns%26domain%3Ddom_1%28a%29%26connected%3D1";
		const cases: [DnsRecord[], string, string[]][] = [
			[
				ownershipRecords("supported.example"),
				"supported.example",
				[
					"domain=supported.example",
					"groupId=ownership",
					redirect,
					`verifytoken=${VERIFY_TOKEN}`,
				],
			],
			[
				mailRecords("eu.supported.example"),
				"eu.supported.example",
				[
					`dkim1=${DKIM_TOKENS[0]}`,
					`dkim2=${DKIM_TOKENS[1]}`,
					`dkim3=${DKIM_TOKENS[2]}`,
					"domain=supported.example",
					"groupId=mail",
					"host=eu",
					redirect,
					"sesregion=eu-north-1",
				],
			],
		];
		for (const [records, domain, signed] of cases) {
			const result = await link(records, domain);
			expect(result?.provider).toBe("Stand-in DNS");
			const [base, query = ""] = (result?.url ?? "").split("?");
			expect(base).toBe(
				"https://connect.standin.example/sync/v2/domainTemplates/providers/atto.seefun.dev/services/mail/apply",
			);
			const pairs = query.split("&");
			expect(pairs.slice(0, -2)).toEqual(signed);
			expect(pairs.at(-2)).toBe("key=_dcpubkeyv1");
			expect(pairs.at(-1)).toMatch(/^sig=[A-Za-z0-9%]+$/);
		}
	});
});

describe("mapping records to the template", () => {
	test("an apex domain's ownership record applies the ownership group", async () => {
		const params = new URL(
			(await link(ownershipRecords("supported.example")))?.url ?? "",
		).searchParams;
		expect(params.get("domain")).toBe("supported.example");
		expect(params.has("host")).toBe(false);
		expect(params.get("groupId")).toBe("ownership");
		expect(params.get("verifytoken")).toBe(VERIFY_TOKEN);
	});

	test("an apex domain's mail records apply the mail group with its DKIM tokens", async () => {
		const params = new URL(
			(await link(mailRecords("supported.example")))?.url ?? "",
		).searchParams;
		expect(params.get("domain")).toBe("supported.example");
		expect(params.has("host")).toBe(false);
		expect(params.get("groupId")).toBe("mail");
		expect([
			params.get("dkim1"),
			params.get("dkim2"),
			params.get("dkim3"),
		]).toEqual(DKIM_TOKENS);
		expect(params.has("verifytoken")).toBe(false);
	});

	test("a subdomain applies to the zone with the subdomain as host", async () => {
		const domain = "team.mail.supported.example";
		for (const records of [ownershipRecords(domain), mailRecords(domain)]) {
			const params = new URL((await link(records, domain))?.url ?? "")
				.searchParams;
			expect(params.get("domain")).toBe("supported.example");
			expect(params.get("host")).toBe("team.mail");
		}
	});

	test("the template file writes exactly the records Atto asks for", async () => {
		const file = JSON.parse(readFileSync(TEMPLATE_FILE, "utf8"));
		expect(file).toEqual(TEMPLATE);
		for (const domain of ["supported.example", "eu.supported.example"]) {
			for (const records of [ownershipRecords(domain), mailRecords(domain)]) {
				const url = (await link(records, domain))?.url ?? "";
				const written = applyAsHost(file, url);
				const sort = <T extends { name: string; type: string; value: string }>(
					list: T[],
				) =>
					[...list].sort((a, b) =>
						`${a.type}${a.name}${a.value}`.localeCompare(
							`${b.type}${b.name}${b.value}`,
						),
					);
				expect(sort(withoutAll(written))).toEqual(
					sort(withoutAll(asWritten(records))),
				);
			}
		}
	});
});

describe("the drift guard", () => {
	const changed: [string, (records: DnsRecord[]) => DnsRecord[]][] = [
		[
			"a DMARC policy the template does not publish",
			(rs) =>
				rs.map((r) =>
					r.host === "_dmarc"
						? { ...r, value: r.value.replace("reject", "none") }
						: r,
				),
		],
		[
			"another mail host",
			(rs) =>
				rs.map((r) =>
					r.type === "MX" && r.host === "@"
						? { ...r, value: "mx2.seefun.dev" }
						: r,
				),
		],
		[
			"a bounce host whose region is not one label",
			(rs) =>
				rs.map((r) =>
					r.type === "MX" && r.host === "bounce"
						? {
								...r,
								value: "feedback-smtp.us-east-1.evil.example.amazonses.com",
							}
						: r,
				),
		],
		[
			"SES DKIM in a regional zone",
			(rs) =>
				rs.map((r) =>
					r.type === "CNAME"
						? { ...r, value: r.value.replace("dkim.", "dkim.af-south-1.") }
						: r,
				),
		],
		[
			"a missing DKIM record",
			(rs) =>
				rs.filter((r) => r.value !== `${DKIM_TOKENS[2]}.dkim.amazonses.com`),
		],
		[
			"a fourth DKIM record",
			() => mailRecords("supported.example", [...DKIM_TOKENS, "abc"]),
		],
		[
			"an extra SPF rule",
			(rs) =>
				rs.map((r) =>
					r.value === "v=spf1 mx -all"
						? { ...r, value: "v=spf1 mx a -all" }
						: r,
				),
		],
		[
			"the mail host's address record",
			(rs) => [
				{
					name: "mx.supported.example",
					host: "mx",
					type: "A",
					value: "Your server's IP address",
					priority: null,
					purpose: "Mail server address",
					required: true,
				},
				...rs,
			],
		],
		[
			"the ownership record next to the mail records",
			(rs) => [...ownershipRecords("supported.example"), ...rs],
		],
		[
			"a DKIM token that is not one label",
			(rs) =>
				rs.map((r) =>
					r.value === `${DKIM_TOKENS[0]}.dkim.amazonses.com`
						? {
								...r,
								name: `evil.example.net.${DKIM_TOKENS[0]}._domainkey.supported.example`,
								value: `evil.example.net.${DKIM_TOKENS[0]}.dkim.amazonses.com`,
							}
						: r,
				),
		],
	];

	for (const [what, change] of changed)
		test(`gives no link for ${what}`, async () => {
			expect(await link(change(mailRecords("supported.example")))).toBeNull();
		});

	test("follows Atto to another SES region", async () => {
		const records = mailRecords("supported.example").map((r) =>
			r.type === "MX" && r.host === "bounce"
				? { ...r, value: "feedback-smtp.us-east-1.amazonses.com" }
				: r,
		);
		const params = new URL((await link(records))?.url ?? "").searchParams;
		expect(params.get("sesregion")).toBe("us-east-1");
	});

	test("gives no link for the mail server's own DKIM keys (no Amazon SES)", async () => {
		const records = mailRecords("supported.example")
			.filter((r) => !r.purpose.includes("Amazon SES"))
			.concat({
				name: "v1-rsa-20261219._domainkey.supported.example",
				host: "v1-rsa-20261219._domainkey",
				type: "TXT",
				value: "v=DKIM1; k=rsa; h=sha256; p=MIIBIjANBgkqh",
				priority: null,
				purpose: "DKIM signature",
				required: true,
			});
		expect(await link(records)).toBeNull();
	});

	test("gives no link for an ownership token of another shape", async () => {
		const records = ownershipRecords("supported.example").map((r) => ({
			...r,
			value: "atto-verify=abc.evil",
		}));
		expect(await link(records)).toBeNull();
	});

	test("gives no link for no records, or a domain outside the zone", async () => {
		expect(await link([])).toBeNull();
		expect(
			await link(mailRecords("other.test"), "other.test", "supported.example"),
		).toBeNull();
	});
});

describe("discovery", () => {
	test("finds a host that has onboarded the template, and asks once", async () => {
		const zone = "cached.example";
		const first = await link(mailRecords(zone), zone, zone);
		const second = await link(
			ownershipRecords(`team.${zone}`),
			`team.${zone}`,
			zone,
		);
		expect(first?.provider).toBe("Stand-in DNS");
		expect(second?.provider).toBe("Stand-in DNS");
		expect(txtSpy).toHaveBeenCalledWith("_domainconnect.cached.example");
		expect(requests.filter((path) => path.includes(zone))).toEqual([
			"/dc/v2/cached.example/settings",
		]);
	});

	test("gives no link when the host has not onboarded the template", async () => {
		const zone = "unsupported.example";
		expect(await link(mailRecords(zone), zone, zone)).toBeNull();
		expect(requests).toContain(
			"/other/v2/domainTemplates/providers/atto.seefun.dev/services/mail",
		);
	});

	test("never asks a host inside a private network", async () => {
		const zone = "private.example";
		network.allowInternal = false;
		try {
			expect(
				await link(mailRecords(zone), zone, zone).catch(() => null),
			).toBeNull();
		} finally {
			network.allowInternal = true;
		}
		expect(requests.some((path) => path.includes(zone))).toBe(false);
	});

	test("gives no link without Domain Connect, a sync page, or a zone the host knows", async () => {
		for (const zone of ["plain.example", "nosync.example", "gone.example"])
			expect(await link(mailRecords(zone), zone, zone)).toBeNull();
	});

	test("gives no link when the host marks a setting critical that Atto ignores", async () => {
		const zone = "crit.example";
		expect(await link(mailRecords(zone), zone, zone)).toBeNull();
	});

	test("gives up on a host that does not answer within a few seconds", async () => {
		const zone = "slow.example";
		const started = Date.now();
		expect(await link(mailRecords(zone), zone, zone)).toBeNull();
		expect(Date.now() - started).toBeLessThan(4500);
	}, 10_000);
});

describe("TXT records already published", () => {
	const zone = "supported.example";
	const at = (label: string, values: string[] | "timeout") =>
		published.set(`${label}.${zone}`, values);

	// Cloudflare ignores txtConflictMatchingMode, so it would add ours beside
	// these, and two DMARC policies count as none.
	for (const [what, label, value] of [
		["an older DMARC policy", "_dmarc", "v=DMARC1; p=none"],
		[
			"another TLS reporting address",
			"_smtp._tls",
			"v=TLSRPTv1; rua=mailto:tls@elsewhere.example",
		],
	] as const)
		test(`gives no link next to ${what}`, async () => {
			at(label, [value]);
			try {
				expect(await link(mailRecords(zone))).toBeNull();
			} finally {
				published.clear();
			}
		});

	test("gives no link when DNS does not answer for a name the template writes", async () => {
		at("_dmarc", "timeout");
		try {
			expect(await link(mailRecords(zone))).toBeNull();
		} finally {
			published.clear();
		}
	});

	test("still links when the zone already holds our exact values", async () => {
		at("_dmarc", [`v=DMARC1; p=reject; rua=mailto:postmaster@${zone}`]);
		at("_smtp._tls", [`v=TLSRPTv1; rua=mailto:postmaster@${zone}`]);
		try {
			expect(await link(mailRecords(zone))).not.toBeNull();
		} finally {
			published.clear();
		}
	});

	test("still links next to other SPF rules or another kind of TXT, which SPFM and DNS keep apart", async () => {
		published.set(zone, [
			"v=spf1 include:_spf.google.com ~all",
			"google-site-verification=abc",
		]);
		at("_dmarc", ["some-other-service=1"]);
		try {
			expect(await link(mailRecords(zone))).not.toBeNull();
		} finally {
			published.clear();
		}
	});
});

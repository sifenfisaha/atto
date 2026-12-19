import { describe, expect, test } from "bun:test";

import type { DnsRecord } from "@mail/jmap/admin";

import { planZone, type ZonePlan, type ZoneRecord } from "../src/auto-setup";
import { satisfies } from "../src/dns";

const want = (
	name: string,
	type: DnsRecord["type"],
	value: string,
	priority: number | null = null,
): DnsRecord => ({
	name,
	host: "",
	type,
	value,
	priority,
	purpose: "",
	required: true,
});

const PLACEHOLDER = want("mx.example.com", "A", "Your server's IP address");
const MX = want("example.com", "MX", "mx.seefun.dev", 10);
const SPF = want("example.com", "TXT", "v=spf1 include:seefun.dev -all");
const DMARC = want(
	"_dmarc.example.com",
	"TXT",
	"v=DMARC1; p=reject; rua=mailto:postmaster@example.com",
);
const DKIM = want(
	"abc._domainkey.example.com",
	"CNAME",
	"abc.dkim.amazonses.com",
);
const BOUNCE_MX = want(
	"bounce.example.com",
	"MX",
	"feedback-smtp.eu-north-1.amazonses.com",
	10,
);
const BOUNCE_SPF = want(
	"bounce.example.com",
	"TXT",
	"v=spf1 include:amazonses.com -all",
);
const EXPECTED = [PLACEHOLDER, MX, SPF, DMARC, DKIM];

const found = (
	id: string,
	name: string,
	type: string,
	content: string,
	priority: number | null = null,
	locked = false,
): ZoneRecord => ({ id, type, name, content, priority, locked });

/** The plan as lines a reader can check against the rules. */
const lines = (plan: ZonePlan) => ({
	changes: plan.changes.map((change) =>
		change.op === "remove"
			? `remove ${change.record.id} for ${change.for.type} ${change.for.name}`
			: `add ${change.record.type} ${change.record.name} ${change.record.value}`,
	),
	unchanged: plan.unchanged.map((record) => `${record.type} ${record.name}`),
});

const ADD_ALL = [
	"add MX example.com mx.seefun.dev",
	"add TXT example.com v=spf1 include:seefun.dev -all",
	"add TXT _dmarc.example.com v=DMARC1; p=reject; rua=mailto:postmaster@example.com",
	"add CNAME abc._domainkey.example.com abc.dkim.amazonses.com",
];

const cases: {
	name: string;
	expected?: DnsRecord[];
	zone: ZoneRecord[];
	changes: string[];
	unchanged: string[];
}[] = [
	{
		name: "an empty zone gets every record but the placeholder A record",
		zone: [],
		changes: ADD_ALL,
		unchanged: [],
	},
	{
		name: "Google Workspace's mail records make way; its site verification stays",
		zone: [
			found("g1", "example.com", "MX", "aspmx.l.google.com", 1),
			found("g2", "example.com", "MX", "alt1.aspmx.l.google.com", 5),
			found("g3", "example.com", "MX", "alt2.aspmx.l.google.com", 5),
			found("g4", "example.com", "MX", "alt3.aspmx.l.google.com", 10),
			found("g5", "example.com", "MX", "alt4.aspmx.l.google.com", 10),
			found(
				"spf",
				"example.com",
				"TXT",
				'"v=spf1 include:_spf.google.com ~all"',
			),
			found("site", "example.com", "TXT", '"google-site-verification=abc"'),
			found("dmarc", "_dmarc.example.com", "TXT", '"v=DMARC1; p=none"'),
		],
		changes: [
			"remove g1 for MX example.com",
			"remove g2 for MX example.com",
			"remove g3 for MX example.com",
			"remove g4 for MX example.com",
			"remove g5 for MX example.com",
			"remove spf for TXT example.com",
			"remove dmarc for TXT _dmarc.example.com",
			...ADD_ALL,
		],
		unchanged: [],
	},
	{
		name: "a zone that already holds every record changes nothing",
		zone: [
			found("mx", "example.com", "MX", "mx.seefun.dev", 10),
			found("spf", "example.com", "TXT", "v=spf1 include:seefun.dev -all"),
			found("dmarc", "_dmarc.example.com", "TXT", DMARC.value),
			found("dkim", "abc._domainkey.example.com", "CNAME", DKIM.value),
		],
		changes: [],
		unchanged: [
			"MX example.com",
			"TXT example.com",
			"TXT _dmarc.example.com",
			"CNAME abc._domainkey.example.com",
		],
	},
	{
		name: "case, a trailing dot, spacing and TXT quoting do not make a record different",
		zone: [
			found("mx", "Example.COM.", "MX", "MX.SeeFun.dev.", 10),
			found(
				"spf",
				"example.com",
				"TXT",
				'"v=spf1  include:seefun.dev" " -all"',
			),
			found(
				"dmarc",
				"_dmarc.example.com",
				"TXT",
				'"v=DMARC1; p=reject; rua=mailto:postmaster@example.com"',
			),
			found(
				"dkim",
				"abc._domainkey.example.com",
				"CNAME",
				"abc.dkim.amazonses.com.",
			),
		],
		changes: [],
		unchanged: [
			"MX example.com",
			"TXT example.com",
			"TXT _dmarc.example.com",
			"CNAME abc._domainkey.example.com",
		],
	},
	{
		name: "our MX host at another priority is replaced",
		expected: [MX],
		zone: [found("mx", "example.com", "MX", "mx.seefun.dev", 20)],
		changes: [
			"remove mx for MX example.com",
			"add MX example.com mx.seefun.dev",
		],
		unchanged: [],
	},
	{
		name: "an expected CNAME clears every other record at its name",
		expected: [DKIM],
		zone: [
			found("old-key", "abc._domainkey.example.com", "TXT", '"v=DKIM1; p=old"'),
			found(
				"other",
				"abc._domainkey.example.com",
				"CNAME",
				"elsewhere.example.net",
			),
			found("ip", "abc._domainkey.example.com", "A", "192.0.2.1"),
		],
		changes: [
			"remove ip for CNAME abc._domainkey.example.com",
			"remove other for CNAME abc._domainkey.example.com",
			"remove old-key for CNAME abc._domainkey.example.com",
			"add CNAME abc._domainkey.example.com abc.dkim.amazonses.com",
		],
		unchanged: [],
	},
	{
		name: "a CNAME at the name of an expected TXT or MX record is removed",
		expected: [DMARC, BOUNCE_MX, BOUNCE_SPF],
		zone: [
			found(
				"dmarc-cname",
				"_dmarc.example.com",
				"CNAME",
				"dmarc.service.example.net",
			),
			found("bounce-cname", "bounce.example.com", "CNAME", "example.com"),
		],
		changes: [
			"remove dmarc-cname for TXT _dmarc.example.com",
			"remove bounce-cname for MX bounce.example.com",
			`add TXT _dmarc.example.com ${DMARC.value}`,
			"add MX bounce.example.com feedback-smtp.eu-north-1.amazonses.com",
			"add TXT bounce.example.com v=spf1 include:amazonses.com -all",
		],
		unchanged: [],
	},
	{
		name: "records at names Atto does not publish, and other kinds at its names, stay",
		zone: [
			found("web", "example.com", "A", "192.0.2.10"),
			found("web6", "example.com", "AAAA", "2001:db8::10"),
			found("www", "www.example.com", "CNAME", "example.com"),
			found("site", "example.com", "TXT", "google-site-verification=abc"),
			found("sub-mx", "shop.example.com", "MX", "mx.other.example", 10),
			found("sub-spf", "shop.example.com", "TXT", "v=spf1 -all"),
			found(
				"old-dmarc-elsewhere",
				"_dmarc.shop.example.com",
				"TXT",
				"v=DMARC1; p=none",
			),
			found("mx", "example.com", "MX", "mx.seefun.dev", 10),
		],
		changes: ADD_ALL.slice(1),
		unchanged: ["MX example.com"],
	},
	{
		name: "the placeholder A record is neither added nor used to clear its name",
		expected: [PLACEHOLDER],
		zone: [
			found("ip", "mx.example.com", "A", "192.0.2.7"),
			found("alias", "mx.example.com", "CNAME", "host.example.net"),
		],
		changes: [],
		unchanged: [],
	},
	{
		name: "an A record with a real address competes with other A records",
		expected: [want("mx.example.com", "A", "192.0.2.8")],
		zone: [found("ip", "mx.example.com", "A", "192.0.2.7")],
		changes: [
			"remove ip for A mx.example.com",
			"add A mx.example.com 192.0.2.8",
		],
		unchanged: [],
	},
	{
		name: "an SPF policy that already covers ours stays, merged or not",
		zone: [
			found(
				"merged",
				"example.com",
				"TXT",
				"v=spf1 include:_spf.google.com include:seefun.dev ~all",
			),
		],
		changes: ADD_ALL.filter((line) => !line.includes("v=spf1")),
		unchanged: ["TXT example.com"],
	},
	{
		name: "an SPF policy that lets everyone send is replaced even with our rule in it",
		zone: [found("open", "example.com", "TXT", "v=spf1 include:seefun.dev +all")],
		changes: ["remove open for TXT example.com", ...ADD_ALL],
		unchanged: [],
	},
	{
		name: "a record matching one of two expected MX hosts stays",
		expected: [MX, want("example.com", "MX", "mx2.seefun.dev", 20)],
		zone: [
			found("ours", "example.com", "MX", "mx.seefun.dev", 10),
			found("theirs", "example.com", "MX", "mx.other.example", 5),
		],
		changes: [
			"remove theirs for MX example.com",
			"add MX example.com mx2.seefun.dev",
		],
		unchanged: ["MX example.com"],
	},
];

describe("planZone", () => {
	for (const c of cases) {
		test(c.name, () => {
			const plan = planZone(c.expected ?? EXPECTED, c.zone);
			expect(lines(plan)).toEqual({
				changes: c.changes,
				unchanged: c.unchanged,
			});
		});
	}

	test("a locked record in the way is planned for removal as it is", () => {
		const routing = found(
			"route1",
			"example.com",
			"MX",
			"route1.mx.cloudflare.net",
			40,
			true,
		);
		const [change] = planZone([MX], [routing]).changes;
		expect(change).toEqual({ op: "remove", record: routing, for: MX });
	});

	test("the plan does not depend on the order the zone lists records in", () => {
		const zone = [
			found("b", "example.com", "MX", "b.example.net", 10),
			found("a", "example.com", "MX", "a.example.net", 10),
			found("spf", "example.com", "TXT", "v=spf1 -all"),
			found("c", "example.com", "MX", "a.example.net", 20),
		];
		const plans = [
			zone,
			[...zone].reverse(),
			[zone[2], zone[0], zone[3], zone[1]],
		]
			.map((order) => planZone(EXPECTED, order as ZoneRecord[]))
			.map(lines);
		expect(plans[1]).toEqual(plans[0] as ReturnType<typeof lines>);
		expect(plans[2]).toEqual(plans[0] as ReturnType<typeof lines>);
		expect(plans[0]?.changes.slice(0, 4)).toEqual([
			"remove a for MX example.com",
			"remove b for MX example.com",
			"remove c for MX example.com",
			"remove spf for TXT example.com",
		]);
	});
});

describe("satisfies", () => {
	const spf = { type: "TXT", value: "v=spf1 mx -all" };
	test.each([
		["the same policy", "v=spf1 mx -all", true],
		["the same policy in other case and spacing", "V=SPF1  MX  -all", true],
		["ours merged into another, ending softly", "v=spf1 include:_spf.google.com mx ~all", true],
		["a policy without our rule", "v=spf1 include:_spf.google.com ~all", false],
		["our rule but letting anyone send", "v=spf1 mx +all", false],
		["our rule with a neutral ending", "v=spf1 mx ?all", false],
		["our rule and no ending", "v=spf1 mx", false],
	])("SPF: %s", (_name, value, result) => {
		expect(satisfies(spf, value)).toBe(result);
	});

	test("other records must match exactly", () => {
		const dmarc = { type: "TXT", value: "v=DMARC1; p=reject" };
		expect(satisfies(dmarc, "v=DMARC1; p=reject")).toBe(true);
		expect(satisfies(dmarc, "v=DMARC1; p=none")).toBe(false);
		const mx = { type: "MX", value: "mx.seefun.dev" };
		expect(satisfies(mx, "MX.seefun.dev.")).toBe(true);
		expect(satisfies(mx, "mx.other.example")).toBe(false);
	});
});

import { describe, expect, test } from "bun:test";

import type { DnsRecord } from "@mail/jmap/admin";

import { toZoneFile } from "../src/zone-file";

/** The production RSA DKIM key from DEPLOYMENT.md: longer than one TXT string. */
const RSA_DKIM =
	"v=DKIM1; k=rsa; h=sha256; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA2tqCO9OhNLs7aZ4Udqp35AHA4AveJZAPg7p1z7zLH9WM+FuasJ0u3xfxjSvKkrLf6PGnj41XVKvKktrW+B1COMlBsVAzSvkVPe8FrPa2xjloP+PvKR/NCyLH+HlrcI/2QXv7Wr6HRDBDh5CBAbtmlonTxxi1WC6bPQXNGi18Kwfjk2TXNbBVYfrfb1CSVzkV8uugdY124+wjccfeTmHmB597lGzsY5wUxX/Pw8v5/E3+Xj8bDZB5LPkt4l5bucVQS6C81Gx7Bq6okAjIvdONOPN86aclrQMhCo7i1UClLNp6n9VJLHlN/UMwtiaHyZq3s9y2NIFH/+3NJFMy2QCkjwIDAQAB";

const record = (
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

const RECORDS: DnsRecord[] = [
	record("mx.example.com", "A", "Your server's IP address"),
	record("example.com", "MX", "mx.seefun.dev", 10),
	record("example.com", "TXT", "v=spf1 mx -all"),
	record(
		"_dmarc.example.com",
		"TXT",
		"v=DMARC1; p=reject; rua=mailto:postmaster@example.com",
	),
	record("v1-rsa-20261116._domainkey.example.com", "TXT", RSA_DKIM),
	record("abc123._domainkey.example.com", "CNAME", "abc123.dkim.amazonses.com"),
	record(
		"bounce.example.com",
		"MX",
		"feedback-smtp.eu-north-1.amazonses.com",
		10,
	),
	record("odd.example.com", "TXT", 'quote " and backslash \\ inside'),
];

type Parsed = {
	name: string;
	type: string;
	ttl: number;
	strings?: string[];
	preference?: number;
	exchange?: string;
	text?: string;
};

/** Loads the file with dnspython's zone parser and lists what it read. */
function parseWithDnspython(zone: string): Parsed[] {
	const script = `
import sys, json, dns.zone, dns.rdatatype
z = dns.zone.from_text(sys.stdin.read(), origin="example.com.", relativize=False, check_origin=False)
out = []
for name, node in z.nodes.items():
    for rds in node.rdatasets:
        for rd in rds:
            item = {"name": name.to_text(), "type": dns.rdatatype.to_text(rds.rdtype), "ttl": rds.ttl}
            if rds.rdtype == dns.rdatatype.TXT:
                item["strings"] = [s.decode() for s in rd.strings]
            elif rds.rdtype == dns.rdatatype.MX:
                item["preference"] = rd.preference
                item["exchange"] = rd.exchange.to_text()
            else:
                item["text"] = rd.to_text()
            out.append(item)
print(json.dumps(out))
`;
	const run = Bun.spawnSync(
		["uvx", "--from", "dnspython", "python", "-I", "-c", script],
		{ stdin: Buffer.from(zone) },
	);
	if (run.exitCode !== 0) throw new Error(run.stderr.toString());
	return JSON.parse(run.stdout.toString()) as Parsed[];
}

const hasUvx = Bun.which("uvx") !== null;

describe("toZoneFile", () => {
	const zone = toZoneFile("example.com", RECORDS);

	test.skipIf(!hasUvx)("is a zone a real BIND parser loads", () => {
		const parsed = parseWithDnspython(zone);
		const find = (name: string, type: string) =>
			parsed.filter((item) => item.name === name && item.type === type);

		// Everything but the placeholder A record, each with a one-hour TTL.
		expect(parsed).toHaveLength(RECORDS.length - 1);
		expect(find("mx.example.com.", "A")).toHaveLength(0);
		expect(parsed.every((item) => item.ttl === 3600)).toBe(true);

		const [mx] = find("example.com.", "MX");
		expect(mx).toMatchObject({ preference: 10, exchange: "mx.seefun.dev." });
		const [cname] = find("abc123._domainkey.example.com.", "CNAME");
		expect(cname?.text).toBe("abc123.dkim.amazonses.com.");

		// The long DKIM key is split into strings DNS accepts, and joins back whole.
		const [dkim] = find("v1-rsa-20261116._domainkey.example.com.", "TXT");
		expect(dkim?.strings?.length).toBe(2);
		expect(dkim?.strings?.every((s) => s.length <= 255)).toBe(true);
		expect(dkim?.strings?.join("")).toBe(RSA_DKIM);

		const [odd] = find("odd.example.com.", "TXT");
		expect(odd?.strings?.join("")).toBe('quote " and backslash \\ inside');
		const [spf] = find("example.com.", "TXT");
		expect(spf?.strings).toEqual(["v=spf1 mx -all"]);
	});

	test("writes absolute names, so the target zone does not matter", () => {
		const lines = zone.split("\n").filter((line) => /\tIN\t/.test(line));
		expect(lines.every((line) => line.split("\t")[0]?.endsWith("."))).toBe(
			true,
		);
	});
});

import { describe, expect, test } from "bun:test";

import { DNS_HOSTS, MAIL_HOSTS, matchProviders } from "../src/providers";

/** A real nameserver (and SOA mailbox, where it matters) for each DNS host. */
const NAMESERVERS: Record<string, { ns: string; soa?: string }> = {
	cloudflare: { ns: "jerry.ns.cloudflare.com." },
	squarespace: { ns: "ns01.squarespacedns.com." },
	netlify: { ns: "dns1.p01.nsone.net.", soa: "domains+netlify.netlify.com." },
	route53: { ns: "ns-1192.awsdns-21.org." },
	"google-cloud-dns": { ns: "ns-cloud-b1.googledomains.com." },
	godaddy: { ns: "ns01.domaincontrol.com." },
	namecheap: { ns: "dns1.registrar-servers.com." },
	porkbun: { ns: "curitiba.ns.porkbun.com." },
	vercel: { ns: "ns1.vercel-dns.com." },
	digitalocean: { ns: "ns1.digitalocean.com." },
	hetzner: { ns: "helium.ns.hetzner.de." },
	namecom: { ns: "ns1dhl.name.com." },
	hostinger: { ns: "ns1.dns-parking.com." },
	ionos: { ns: "ns1045.ui-dns.com." },
	ovh: { ns: "ns100.ovh.net." },
	gandi: { ns: "ns-52-a.gandi.net." },
};

/** A real MX host for each mail host. */
const MX_HOSTS: Record<string, string> = {
	"google-workspace": "smtp.google.com",
	"microsoft-365": "ikea-com.i-v1.mx.microsoft",
	zoho: "mx.zoho.eu",
	icloud: "mx01.mail.icloud.com",
	proton: "mail.protonmail.ch",
	fastmail: "in1-smtp.messagingengine.com",
	"cloudflare-email-routing": "route1.mx.cloudflare.net",
	improvmx: "mx1.improvmx.com",
	"forward-email": "mx1.forwardemail.net",
	"namecheap-private-email": "mx1.privateemail.com",
	"namecheap-forwarding": "eforward1.registrar-servers.com",
	"namecheap-hosting": "mx1-hosting.jellyfish.systems",
	godaddy: "mailstore1.secureserver.net",
	titan: "mx1.titan.email",
	"amazon-workmail": "inbound-smtp.eu-west-1.amazonaws.com",
	migadu: "aspmx1.migadu.com",
	"porkbun-forwarding": "fwd1.porkbun.com",
	"gandi-mail": "spool.mail.gandi.net",
};

const match = (input: Partial<Parameters<typeof matchProviders>[0]> = {}) =>
	matchProviders({
		zone: "example.com",
		nameservers: [],
		soa: null,
		mx: [],
		mailHost: "mx.seefun.dev",
		...input,
	});

describe("matchProviders", () => {
	test.each(DNS_HOSTS.map((entry) => entry.id))(
		"recognises DNS host %s from its nameservers",
		(id) => {
			const example = NAMESERVERS[id];
			expect(example).toBeDefined();
			const found = match({
				nameservers: [example?.ns ?? ""],
				soa: example?.soa ?? null,
			});
			expect(found.dns?.id).toBe(id);
		},
	);

	test.each(MAIL_HOSTS.map((entry) => entry.id))(
		"recognises mail host %s from its MX",
		(id) => {
			const found = match({ mx: [MX_HOSTS[id] ?? ""] });
			expect(found.mail).toMatchObject({ id, here: false });
		},
	);

	test("says when the domain's mail already comes here", () => {
		const found = match({ mx: ["MX.SEEFUN.DEV."] });
		expect(found.mail).toEqual({
			id: "atto",
			name: "Atto",
			here: true,
			tips: [],
		});
		expect(found.mx).toEqual(["mx.seefun.dev"]);
	});

	test("tells Netlify apart from other zones on the same NS1 nameservers", () => {
		const ns1 = ["dns1.p01.nsone.net", "dns2.p01.nsone.net"];
		expect(match({ nameservers: ns1, soa: "hostmaster.nsone.net" }).dns).toBe(
			null,
		);
		// Squarespace serves from NS1 and its own nameservers together.
		expect(
			match({
				nameservers: [...ns1, "ns01.squarespacedns.com"],
				soa: "hostmaster.nsone.net",
			}).dns?.id,
		).toBe("squarespace");
		// airbnb.com: NS1 beside Route 53.
		expect(
			match({
				nameservers: [...ns1, "ns-558.awsdns-05.net"],
				soa: "awsdns-hostmaster.amazon.com",
			}).dns?.id,
		).toBe("route53");
	});

	test("matches whole labels only", () => {
		const found = match({
			nameservers: ["ns1.notcloudflare.com"],
			mx: ["smtp.notgoogle.com"],
		});
		expect(found.dns).toBe(null);
		expect(found.mail).toBe(null);
	});

	test("reports unknown providers as null, with what it saw", () => {
		const found = match({
			nameservers: ["NS1.Example.NET."],
			mx: ["mail.example.net."],
		});
		expect(found).toEqual({
			dns: null,
			mail: null,
			nameservers: ["ns1.example.net"],
			mx: ["mail.example.net"],
		});
	});

	test("gives Cloudflare its import path and DNS-only advice", () => {
		const dns = match({ nameservers: ["hassan.ns.cloudflare.com"] }).dns;
		expect(dns?.apex).toBe("@");
		expect(dns?.zoneImport?.note).toContain("Proxy imported DNS records");
		expect(dns?.tips.join(" ")).toContain("DNS only (grey cloud)");
		expect(dns?.dnsUrl).toStartWith("https://dash.cloudflare.com/");
	});
});

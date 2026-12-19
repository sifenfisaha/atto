import { publicResolver } from "./dns";
import { PRODUCT } from "./plans";

/** Where a domain's DNS records are edited, and how that provider wants them. */
export type DnsHost = {
	id: string;
	name: string;
	/** The provider's page for this zone's records. Null when it has no stable link. */
	dnsUrl: string | null;
	/** Menu path to import a BIND zone file, for providers whose dashboard can. */
	zoneImport: null | { path: string; note: string | null };
	/** How the provider's record editor writes the zone apex. */
	apex: "@" | "";
	/** Short plain sentences. */
	tips: string[];
};

/** Who receives a domain's mail today. */
export type MailHost = {
	id: string;
	name: string;
	/** The domain's MX already points at this service. */
	here: boolean;
	tips: string[];
};

export type Providers = {
	dns: DnsHost | null;
	mail: MailHost | null;
	/** The zone's nameservers, lowercase, without the trailing dot. */
	nameservers: string[];
	/** The domain's MX hosts, most preferred first. */
	mx: string[];
};

type DnsHostEntry = Omit<DnsHost, "dnsUrl"> & {
	/** Matches one of the zone's nameservers. */
	ns: RegExp;
	/**
	 * Matches the zone's SOA mailbox, for a provider whose nameservers are
	 * shared with others (Netlify runs on NS1's).
	 */
	soa?: RegExp;
	dnsUrl: ((zone: string) => string) | null;
};

type MailHostEntry = Omit<MailHost, "here"> & {
	/** Matches one of the domain's MX hosts. */
	mx: RegExp;
};

/** Matches `host` and any name under it. */
const under = (...hosts: string[]) =>
	new RegExp(
		`(^|\\.)(${hosts.map((host) => host.replaceAll(".", "\\.")).join("|")})$`,
	);

/**
 * Checked in order, and a zone can use nameservers of more than one
 * provider, so a provider whose nameservers are unique to it comes before one
 * whose nameservers it shares (Squarespace also uses NS1's and Google's).
 * Facts are from each provider's own documentation, checked 2026-12-19.
 */
export const DNS_HOSTS: DnsHostEntry[] = [
	{
		id: "cloudflare",
		name: "Cloudflare",
		ns: under(
			"ns.cloudflare.com",
			"foundationdns.com",
			"foundationdns.net",
			"foundationdns.org",
		),
		// Cloudflare's documented deep link: it asks which account and domain.
		dnsUrl: () => "https://dash.cloudflare.com/?to=/:account/:zone/dns/records",
		zoneImport: {
			path: "DNS → Records → Import and Export → Import DNS records",
			note: "Leave “Proxy imported DNS records” off.",
		},
		apex: "@",
		tips: [
			"Set every CNAME record to DNS only (grey cloud). Cloudflare's proxy hides a DKIM record from the servers that check it.",
		],
	},
	{
		id: "squarespace",
		name: "Squarespace",
		ns: under("squarespacedns.com", "systemdns.com"),
		dnsUrl: () => "https://account.squarespace.com/domains",
		zoneImport: null,
		apex: "@",
		tips: ["Add each record as a custom record on the domain's DNS page."],
	},
	{
		id: "netlify",
		name: "Netlify",
		ns: /(^|\.)dns\d\.p\d+\.nsone\.net$/,
		soa: /netlify/,
		dnsUrl: null,
		zoneImport: null,
		apex: "@",
		tips: [],
	},
	{
		id: "route53",
		name: "Amazon Route 53",
		ns: /(^|\.)awsdns-\d+\.(com|net|org|co\.uk)$/,
		dnsUrl: () => "https://console.aws.amazon.com/route53/v2/hostedzones",
		zoneImport: {
			path: "Hosted zones → your domain → Import zone file",
			note: "Paste the file's contents. The import stops if the zone already has a record with the same name and type, such as a TXT record on the domain itself; add those by hand.",
		},
		apex: "",
		tips: [
			"Enter an MX value as priority and host together, like 10 mx.example.com.",
			"Put each TXT value in double quotes. All TXT values for one name share one record, one per line.",
		],
	},
	{
		// Domains moved from Google Domains to Squarespace kept these
		// nameservers, and nothing in DNS tells the two apart.
		id: "google-cloud-dns",
		name: "Google Cloud DNS or Squarespace",
		ns: /(^|\.)ns-cloud-[a-z]\d+\.googledomains\.com$/,
		dnsUrl: null,
		zoneImport: null,
		apex: "@",
		tips: [
			"Bought the domain through Google Domains? Its records are now at Squarespace, on the domain's DNS page.",
			"In Google Cloud DNS, leave the DNS name empty for the domain itself and end MX hosts with a dot.",
		],
	},
	{
		id: "godaddy",
		name: "GoDaddy",
		ns: under("domaincontrol.com"),
		dnsUrl: null,
		zoneImport: null,
		apex: "@",
		tips: [],
	},
	{
		id: "namecheap",
		name: "Namecheap",
		ns: under("registrar-servers.com", "namecheaphosting.com"),
		dnsUrl: null,
		zoneImport: null,
		apex: "@",
		tips: [
			"Records are under Domain List → Manage → Advanced DNS.",
			"Set Mail Settings to Custom MX there before adding the MX record. Namecheap only saves MX records in that mode.",
		],
	},
	{
		id: "porkbun",
		name: "Porkbun",
		ns: under("ns.porkbun.com"),
		dnsUrl: null,
		zoneImport: null,
		apex: "",
		tips: [
			"Delete Porkbun's email forwarding MX records (fwd1 and fwd2.porkbun.com) before adding the new one.",
		],
	},
	{
		id: "vercel",
		name: "Vercel",
		ns: under("vercel-dns.com"),
		dnsUrl: () => "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fdomains",
		zoneImport: null,
		apex: "",
		tips: [],
	},
	{
		id: "digitalocean",
		name: "DigitalOcean",
		ns: under("digitalocean.com"),
		dnsUrl: () => "https://cloud.digitalocean.com/networking/domains",
		zoneImport: null,
		apex: "@",
		tips: [],
	},
	{
		id: "hetzner",
		name: "Hetzner",
		ns: under("ns.hetzner.com", "ns.hetzner.de"),
		dnsUrl: () => "https://console.hetzner.com",
		zoneImport: {
			path: "DNS → your zone → Actions → Edit zone file",
			note: "Paste the file's records at the end. Keep the records already there.",
		},
		apex: "@",
		tips: [
			"End MX and CNAME targets with a dot, or Hetzner adds your domain to them.",
		],
	},
	{
		id: "namecom",
		name: "Name.com",
		ns: under("name.com"),
		dnsUrl: null,
		zoneImport: null,
		apex: "",
		tips: [],
	},
	{
		id: "hostinger",
		name: "Hostinger",
		ns: under("dns-parking.com"),
		dnsUrl: () => "https://hpanel.hostinger.com/domains",
		zoneImport: {
			path: "Domains → Manage → DNS / Nameservers → Import/Export",
			note: "Choose Append. Replace deletes every record already there, mail included.",
		},
		apex: "@",
		tips: [],
	},
	{
		id: "ionos",
		name: "IONOS",
		ns: /(^|\.)ui-dns\.(com|de|org|biz)$/,
		dnsUrl: null,
		zoneImport: null,
		apex: "@",
		tips: [
			"If an IONOS mail service uses this domain, deactivate its MX record before adding the new one.",
		],
	},
	{
		id: "ovh",
		name: "OVHcloud",
		ns: under("ovh.net", "ovh.ca", "anycast.me"),
		dnsUrl: null,
		zoneImport: null,
		apex: "@",
		tips: [],
	},
	{
		id: "gandi",
		name: "Gandi",
		ns: under("gandi.net"),
		dnsUrl: null,
		zoneImport: null,
		apex: "@",
		tips: [],
	},
];

const SWITCH_MX_TIP =
	"Set Mail Settings to Custom MX in Advanced DNS before adding the new MX record.";

export const MAIL_HOSTS: MailHostEntry[] = [
	{
		id: "google-workspace",
		name: "Google Workspace",
		mx: under("google.com", "googlemail.com"),
		tips: [],
	},
	{
		id: "microsoft-365",
		name: "Microsoft 365",
		mx: under("mail.protection.outlook.com", "mx.microsoft"),
		tips: [],
	},
	{
		id: "zoho",
		name: "Zoho Mail",
		mx: /(^|\.)(zoho\.(com|eu|in|com\.au|jp|uk|sa|ae|com\.cn)|zohocloud\.ca|mgovcloud\.in)$/,
		tips: [],
	},
	{
		id: "icloud",
		name: "iCloud Mail",
		mx: under("mail.icloud.com"),
		tips: [
			"In iCloud settings, choose Stop using this domain under Custom Email Domain, then remove Apple's records.",
		],
	},
	{
		id: "proton",
		name: "Proton Mail",
		mx: under("protonmail.ch"),
		tips: [],
	},
	{
		id: "fastmail",
		name: "Fastmail",
		mx: under("messagingengine.com"),
		tips: [],
	},
	{
		id: "cloudflare-email-routing",
		name: "Cloudflare Email Routing",
		mx: under("mx.cloudflare.net"),
		tips: [
			"Cloudflare locks the records Email Routing added. Unlock them under Email Routing → Settings before you replace them.",
			"Turn Email Routing off once mail arrives here.",
		],
	},
	{
		id: "improvmx",
		name: "ImprovMX",
		mx: under("improvmx.com"),
		tips: [],
	},
	{
		id: "forward-email",
		name: "Forward Email",
		mx: under("forwardemail.net"),
		tips: [],
	},
	{
		id: "namecheap-private-email",
		name: "Namecheap Private Email",
		mx: under("privateemail.com"),
		tips: [SWITCH_MX_TIP],
	},
	{
		id: "namecheap-forwarding",
		name: "Namecheap email forwarding",
		mx: /(^|\.)eforward\d+\.registrar-servers\.com$/,
		tips: [SWITCH_MX_TIP],
	},
	{
		id: "namecheap-hosting",
		name: "Namecheap hosting",
		mx: under("jellyfish.systems"),
		tips: [],
	},
	{
		id: "godaddy",
		name: "GoDaddy email",
		mx: under("secureserver.net"),
		tips: [],
	},
	{
		id: "titan",
		name: "Titan Mail",
		mx: under("titan.email"),
		tips: [],
	},
	{
		// SES receiving uses the same hosts, so MX cannot tell them apart.
		id: "amazon-workmail",
		name: "Amazon WorkMail or SES",
		mx: /(^|\.)inbound-smtp\.[a-z0-9-]+\.amazonaws\.com$/,
		tips: [],
	},
	{
		id: "migadu",
		name: "Migadu",
		mx: under("migadu.com"),
		tips: [],
	},
	{
		id: "porkbun-forwarding",
		name: "Porkbun email forwarding",
		mx: under("porkbun.com"),
		tips: [],
	},
	{
		id: "gandi-mail",
		name: "Gandi Mail",
		mx: under("mail.gandi.net"),
		tips: [],
	},
];

const clean = (host: string) => host.trim().replace(/\.$/, "").toLowerCase();

/**
 * Names the providers behind a zone's nameservers and a domain's MX hosts.
 * `soa` is the zone's SOA mailbox; `mailHost` is this service's own MX host,
 * when it has one.
 */
export function matchProviders(input: {
	zone: string;
	nameservers: string[];
	soa: string | null;
	mx: string[];
	mailHost: string | null;
}): Providers {
	const nameservers = input.nameservers.map(clean);
	const mx = input.mx.map(clean);
	const soa = input.soa ? clean(input.soa) : "";
	const dnsEntry = DNS_HOSTS.find(
		(entry) =>
			nameservers.some((ns) => entry.ns.test(ns)) &&
			(!entry.soa || entry.soa.test(soa)),
	);
	const here = input.mailHost ? mx.includes(clean(input.mailHost)) : false;
	const mailEntry = here
		? null
		: MAIL_HOSTS.find((entry) => mx.some((host) => entry.mx.test(host)));
	return {
		dns: dnsEntry
			? {
					id: dnsEntry.id,
					name: dnsEntry.name,
					dnsUrl: dnsEntry.dnsUrl?.(input.zone) ?? null,
					zoneImport: dnsEntry.zoneImport,
					apex: dnsEntry.apex,
					tips: dnsEntry.tips,
				}
			: null,
		mail: here
			? { id: "atto", name: PRODUCT, here: true, tips: [] }
			: mailEntry
				? {
						id: mailEntry.id,
						name: mailEntry.name,
						here: false,
						tips: mailEntry.tips,
					}
				: null,
		nameservers,
		mx,
	};
}

const LOOKUP_TTL = 10 * 60_000;
const lookups = new Map<string, { values: string[]; at: number }>();

/**
 * Values from one DNS lookup, cached for ten minutes. A name that does not
 * exist answers with none; a lookup that fails is not cached.
 */
async function cached(
	key: string,
	resolve: () => Promise<string[]>,
): Promise<string[]> {
	const hit = lookups.get(key);
	if (hit && Date.now() - hit.at < LOOKUP_TTL) return hit.values;
	let values: string[];
	try {
		values = await resolve();
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code !== "ENOTFOUND" && code !== "ENODATA") return [];
		values = [];
	}
	if (lookups.size > 5000) lookups.clear();
	lookups.set(key, { values, at: Date.now() });
	return values;
}

/** Looks up who hosts a domain's DNS (from its zone) and its mail (from its MX). */
export async function detectProviders(
	name: string,
	zone: string,
	mailHost: string | null,
): Promise<Providers> {
	const resolver = publicResolver(3000, 1);
	const [nameservers, soa, mx] = await Promise.all([
		cached(`ns:${zone}`, () => resolver.resolveNs(zone)),
		cached(`soa:${zone}`, async () => [
			(await resolver.resolveSoa(zone)).hostmaster,
		]),
		cached(`mx:${name}`, async () =>
			(await resolver.resolveMx(name))
				.sort((a, b) => a.priority - b.priority)
				.map((record) => record.exchange),
		),
	]);
	return matchProviders({
		zone,
		nameservers,
		soa: soa[0] ?? null,
		mx,
		mailHost,
	});
}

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

const CLOUDFLARE_DKIM_TIP =
	"Set every CNAME record to DNS only (grey cloud). A proxied DKIM record cannot be verified.";

export const DNS_HOSTS: DnsHostEntry[] = [
	{
		id: "cloudflare",
		name: "Cloudflare",
		ns: under("ns.cloudflare.com"),
		dnsUrl: (zone) => `https://dash.cloudflare.com/?to=/:account/${zone}/dns`,
		zoneImport: {
			path: "DNS → Records → Import and Export → Import DNS records",
			note: "Leave “Proxy imported DNS records” off.",
		},
		apex: "@",
		tips: [CLOUDFLARE_DKIM_TIP],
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
		ns: under("registrar-servers.com"),
		dnsUrl: (zone) =>
			`https://ap.www.namecheap.com/Domains/DomainControlPanel/${zone}/advancedns`,
		zoneImport: null,
		apex: "@",
		tips: [
			"Set Mail Settings to Custom MX on the Advanced DNS page before adding the MX record.",
		],
	},
	{
		id: "route53",
		name: "Amazon Route 53",
		ns: /(^|\.)awsdns-\d+\.(com|net|org|co\.uk)$/,
		dnsUrl: () => "https://console.aws.amazon.com/route53/v2/hostedzones",
		zoneImport: {
			path: "Hosted zones → your domain → Import zone file",
			note: null,
		},
		apex: "",
		tips: [
			"Leave Record name empty for the domain itself.",
			"Enter an MX value as priority and host together, like 10 mx.example.com.",
		],
	},
	{
		id: "google-cloud-dns",
		name: "Google Cloud DNS",
		ns: /(^|\.)ns-cloud-[a-z]\d+\.googledomains\.com$/,
		dnsUrl: () => "https://console.cloud.google.com/net-services/dns/zones",
		zoneImport: null,
		apex: "",
		tips: [],
	},
	{
		id: "squarespace",
		name: "Squarespace",
		ns: under("squarespacedns.com"),
		dnsUrl: null,
		zoneImport: null,
		apex: "@",
		tips: [],
	},
	{
		id: "porkbun",
		name: "Porkbun",
		ns: under("ns.porkbun.com"),
		dnsUrl: null,
		zoneImport: null,
		apex: "",
		tips: [],
	},
	{
		id: "vercel",
		name: "Vercel",
		ns: under("vercel-dns.com"),
		dnsUrl: null,
		zoneImport: null,
		apex: "",
		tips: [],
	},
	{
		id: "netlify",
		name: "Netlify",
		ns: /(^|\.)dns\d\.p\d+\.nsone\.net$/,
		dnsUrl: null,
		zoneImport: null,
		apex: "@",
		tips: [],
	},
	{
		id: "digitalocean",
		name: "DigitalOcean",
		ns: under("digitalocean.com"),
		dnsUrl: (zone) =>
			`https://cloud.digitalocean.com/networking/domains/${zone}`,
		zoneImport: null,
		apex: "@",
		tips: [],
	},
	{
		id: "hetzner",
		name: "Hetzner",
		ns: under("ns.hetzner.com", "ns.hetzner.de"),
		dnsUrl: null,
		zoneImport: { path: "DNS → your zone → Import zone file", note: null },
		apex: "@",
		tips: [],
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
		dnsUrl: null,
		zoneImport: null,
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
		tips: [],
	},
	{
		id: "ovh",
		name: "OVHcloud",
		ns: under("ovh.net", "ovh.ca", "anycast.me"),
		dnsUrl: null,
		zoneImport: null,
		apex: "",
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
		mx: /(^|\.)zoho\.(com|eu|in|com\.au|com\.cn|jp|sa)$|(^|\.)zohocloud\.ca$/,
		tips: [],
	},
	{
		id: "icloud",
		name: "iCloud Mail",
		mx: under("mail.icloud.com"),
		tips: [],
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
			"Cloudflare locks the MX records Email Routing added. Turn Email Routing off before replacing them.",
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
		tips: [],
	},
	{
		id: "namecheap-forwarding",
		name: "Namecheap email forwarding",
		mx: /(^|\.)eforward\d+\.registrar-servers\.com$/,
		tips: [],
	},
	{
		id: "godaddy",
		name: "GoDaddy email",
		mx: under("secureserver.net"),
		tips: [],
	},
	{
		id: "amazon-workmail",
		name: "Amazon WorkMail",
		mx: /(^|\.)inbound-smtp\.[a-z0-9-]+\.amazonaws\.com$/,
		tips: [],
	},
	{
		id: "migadu",
		name: "Migadu",
		mx: under("migadu.com"),
		tips: [],
	},
];

const clean = (host: string) => host.trim().replace(/\.$/, "").toLowerCase();

/**
 * Names the providers behind a zone's nameservers and a domain's MX hosts.
 * `mailHost` is this service's own MX host, when it has one.
 */
export function matchProviders(input: {
	zone: string;
	nameservers: string[];
	mx: string[];
	mailHost: string | null;
}): Providers {
	const nameservers = input.nameservers.map(clean);
	const mx = input.mx.map(clean);
	const dnsEntry = DNS_HOSTS.find((entry) =>
		nameservers.some((ns) => entry.ns.test(ns)),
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
			? { id: "here", name: PRODUCT, here: true, tips: [] }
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
const lookups = new Map<string, { hosts: string[]; at: number }>();

/**
 * Hostnames from one DNS lookup, cached for ten minutes. A name that does not
 * exist answers with none; a lookup that fails is not cached.
 */
async function cachedHosts(
	key: string,
	resolve: () => Promise<string[]>,
): Promise<string[]> {
	const cached = lookups.get(key);
	if (cached && Date.now() - cached.at < LOOKUP_TTL) return cached.hosts;
	let hosts: string[];
	try {
		hosts = await resolve();
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code !== "ENOTFOUND" && code !== "ENODATA") return [];
		hosts = [];
	}
	if (lookups.size > 5000) lookups.clear();
	lookups.set(key, { hosts, at: Date.now() });
	return hosts;
}

/** Looks up who hosts a domain's DNS (from its zone's NS) and its mail (from its MX). */
export async function detectProviders(
	name: string,
	zone: string,
	mailHost: string | null,
): Promise<Providers> {
	const resolver = publicResolver(3000, 1);
	const [nameservers, mx] = await Promise.all([
		cachedHosts(`ns:${zone}`, () => resolver.resolveNs(zone)),
		cachedHosts(`mx:${name}`, async () =>
			(await resolver.resolveMx(name))
				.sort((a, b) => a.priority - b.priority)
				.map((record) => record.exchange),
		),
	]);
	return matchProviders({ zone, nameservers, mx, mailHost });
}

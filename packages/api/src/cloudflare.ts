import type { DnsRecord } from "@mail/jmap/admin";

import type { CloudflareApplied, CloudflarePreview } from "./auto-setup";

/**
 * Cloudflare's page for creating an API token, filled in with what Atto needs
 * and named after the domain. The customer only picks the zone.
 */
export function cloudflareKeyUrl(domainName: string): string {
	const permissions = JSON.stringify([{ key: "dns", type: "edit" }]);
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

/** Reads the zone holding the domain and plans the changes. Changes nothing. */
export async function previewCloudflare(
	_key: string,
	_domainName: string,
	_expected: DnsRecord[],
): Promise<CloudflarePreview> {
	throw new Error("previewCloudflare is not built yet");
}

/**
 * Plans again from the zone as it is now and applies it: Email Routing off
 * when it holds the domain's mail, removals, then additions. Running it twice
 * changes nothing the second time.
 */
export async function applyCloudflare(
	_key: string,
	_domainName: string,
	_expected: DnsRecord[],
): Promise<CloudflareApplied> {
	throw new Error("applyCloudflare is not built yet");
}

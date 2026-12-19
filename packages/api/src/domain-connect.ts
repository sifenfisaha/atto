import type { DnsRecord } from "@mail/jmap/admin";

/** The key Atto signs Domain Connect links with. Null turns the feature off. */
export type DomainConnectConfig = {
	/** PKCS#8 PEM of the RSA private key. */
	privateKey: string;
	/** The `key` parameter: the TXT label under the public key domain. */
	keyId: string;
};

export type DomainConnectEnv = {
	DOMAIN_CONNECT_PRIVATE_KEY?: string;
	DOMAIN_CONNECT_KEY_ID?: string;
};

export function createDomainConnectConfig(
	_env: DomainConnectEnv,
): DomainConnectConfig | null {
	return null;
}

/**
 * A signed link to the DNS host's own page that applies Atto's template for
 * these records. Null when the host has no Domain Connect, has not onboarded
 * the template, or the records do not fit the template.
 */
export async function connectLink(
	_config: DomainConnectConfig,
	_input: {
		/** The zone holding the domain: example.com for mail.example.com. */
		zone: string;
		domainName: string;
		/** The records the domain needs now, as `zoneFile` lists them. */
		records: DnsRecord[];
		/** Where the host sends the customer back. */
		redirectUri: string;
	},
): Promise<{ provider: string; url: string } | null> {
	return null;
}

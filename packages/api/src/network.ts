import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/** Networks a customer must not send Atto's server into. */
const INTERNAL = new BlockList();
for (const [network, bits] of [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.168.0.0", 16],
] as const)
	INTERNAL.addSubnet(network, bits, "ipv4");
for (const [network, bits] of [
	["::", 128],
	["::1", 128],
	["fc00::", 7],
	["fe80::", 10],
] as const)
	INTERNAL.addSubnet(network, bits, "ipv6");

/**
 * Tests turn this on to reach their stand-ins on 127.0.0.1, and so does a
 * development server with IMPORT_ALLOW_PRIVATE_HOSTS. A production build
 * never sets it.
 */
export const network = { allowInternal: false };

export class PrivateNetworkError extends Error {
	constructor(host: string) {
		super(`${host} points into a private network`);
		this.name = "PrivateNetworkError";
	}
}

function isInternal(address: string, family: number) {
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
	return mapped
		? INTERNAL.check(mapped, "ipv4")
		: INTERNAL.check(address, family === 6 ? "ipv6" : "ipv4");
}

/**
 * Resolves a host a customer named and refuses one with any address inside a
 * private network. Connect to the address returned, not to the name: a second
 * lookup could be answered differently.
 */
export async function resolvePublic(
	host: string,
): Promise<{ address: string; internal: boolean }> {
	const name = host.replace(/^\[|\]$/g, "");
	const family = isIP(name);
	const addresses = family
		? [{ address: name, family }]
		: await lookup(name, { all: true, verbatim: true });
	const internal = addresses.some(({ address, family }) =>
		isInternal(address, family),
	);
	const [first] = addresses;
	if (!first || (internal && !network.allowInternal))
		throw new PrivateNetworkError(name);
	return { address: first.address, internal };
}

/** Refuses a URL whose host resolves into a private network. */
export async function assertPublic(url: string) {
	await resolvePublic(new URL(url).hostname);
}

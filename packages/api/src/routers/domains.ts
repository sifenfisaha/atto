import type { Database } from "@mail/db";
import { mailbox } from "@mail/db/schema/mail";
import { domain } from "@mail/db/schema/workspace";
import {
	createDomain,
	type DnsRecord,
	type Domain,
	deleteDomain,
	listDomains,
	setCatchAll,
} from "@mail/jmap/admin";
import { JmapError } from "@mail/jmap/client";
import { ORPCError } from "@orpc/server";
import { and, asc, count, eq, isNotNull, isNull, like, ne } from "drizzle-orm";
import { z } from "zod";

import type {
	AutoSetup,
	CloudflareApplied,
	CloudflarePreview,
} from "../auto-setup";
import {
	applyCloudflare,
	cloudflareKeyUrl,
	previewCloudflare,
} from "../cloudflare";
import type { Context, MailConfig } from "../context";
import {
	checkRecords,
	type DnsStatus,
	hasTxtRecord,
	hostIn,
	zoneOf,
} from "../dns";
import { connectLink } from "../domain-connect";
import { workspaceProcedure } from "../index";
import { assertActive, assertRate } from "../limits";
import { adminClient } from "../mail";
import { PRODUCT, planFor, VERIFY_LABEL, verifyValue } from "../plans";
import { detectProviders } from "../providers";
import { type SendingDomain, type SesConfig, sendingDomain } from "../ses";
import { toZoneFile } from "../zone-file";

/** An expected record with what public DNS holds for it. */
export type CheckedRecord = DnsRecord & {
	host: string;
	status: DnsStatus;
	found: string[];
};

const domainName = z
	.string()
	.trim()
	.toLowerCase()
	.regex(
		/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/,
		"Enter a domain like example.com",
	);

const inside = (name: string, domainName: string) =>
	name === domainName || name.endsWith(`.${domainName}`);

/**
 * The records a customer publishes for their domain. The mail server's zone
 * also lists records for its own hostname; those belong to the service, so
 * they are only shown when the hostname is inside the customer's domain.
 */
function customerRecords(
	mailHost: string | null,
	domainName: string,
	records: DnsRecord[],
	sesRelays: boolean,
) {
	// Autoconfig and MTA-STS records need HTTPS endpoints on the customer's
	// domain that the service does not provide, so they are not offered. While
	// Amazon SES relays, the mail server does not sign, so its DKIM keys are
	// not needed (SES's are).
	const own = records.filter(
		(record) =>
			inside(record.name, domainName) &&
			(record.required || record.purpose === "TLS reporting") &&
			!(sesRelays && record.purpose === "DKIM signature"),
	);
	if (!mailHost || !inside(mailHost, domainName)) return own;
	const host = mailHost.slice(0, -domainName.length - 1);
	return [
		{
			name: mailHost,
			host,
			type: "A",
			value: "Your server's IP address",
			priority: null,
			purpose: "Mail server address",
			required: true,
		} satisfies DnsRecord,
		...own,
	];
}

/**
 * Every record an active domain needs, in the order the Domains page and
 * `check` both use: the mail server's first, then Amazon SES's.
 */
const listedRecords = (
	mail: MailConfig,
	server: Domain,
	domainName: string,
	sending: SendingDomain | null,
) => [
	...customerRecords(
		server.mailHost,
		domainName,
		server.records,
		Boolean(mail.ses),
	),
	...(sending?.records ?? []),
];

/**
 * Amazon SES's view of an active domain for the Domains page. A failed lookup
 * counts as pending with no records, so one SES error does not break the page.
 */
async function sendingOrPending(
	ses: SesConfig | null,
	domainName: string,
): Promise<SendingDomain | null> {
	if (!ses) return null;
	try {
		return await sendingDomain(ses, domainName);
	} catch (error) {
		console.error(`Amazon SES lookup for ${domainName} failed`, error);
		return { ready: false, records: [] };
	}
}

/** Whether mail from the domain can reach other providers. Null without SES. */
const sendingState = (
	sending: SendingDomain | null,
): "ready" | "pending" | null =>
	sending ? (sending.ready ? "ready" : "pending") : null;

const MAIL_HOST_TTL = 10 * 60_000;
let mailHostCache: { host: string | null; at: number } | null = null;

/** The MX host every domain on the mail server points at. Null if unknown. */
async function serviceMailHost(mail: MailConfig): Promise<string | null> {
	if (mailHostCache && Date.now() - mailHostCache.at < MAIL_HOST_TTL)
		return mailHostCache.host;
	try {
		const host =
			(await listDomains(adminClient(mail))).find((d) => d.mailHost)
				?.mailHost ?? null;
		mailHostCache = { host, at: Date.now() };
		return host;
	} catch {
		return null;
	}
}

async function findDomain(db: Context["db"], workspaceId: string, id: string) {
	const [row] = await db
		.select()
		.from(domain)
		.where(and(eq(domain.id, id), eq(domain.workspaceId, workspaceId)))
		.limit(1);
	if (!row) throw new ORPCError("NOT_FOUND", { message: "Domain not found" });
	return row;
}

const addressCount = async (
	db: Context["db"],
	workspaceId: string,
	domainName: string,
) => {
	const [row] = await db
		.select({ value: count() })
		.from(mailbox)
		.where(
			and(
				eq(mailbox.workspaceId, workspaceId),
				like(mailbox.email, `%@${domainName}`),
			),
		);
	return row?.value ?? 0;
};

type DomainRow = typeof domain.$inferSelect;

/** A workspace's domains as the Domains page and guided setup show them. */
export async function describeDomains(
	context: { db: Database; mail: MailConfig },
	rows: DomainRow[],
) {
	if (rows.length === 0) return [];
	const [live, mailHost] = await Promise.all([
		rows.some((row) => row.serverId)
			? listDomains(adminClient(context.mail))
			: [],
		serviceMailHost(context.mail),
	]);

	return Promise.all(
		rows.map(async (row) => {
			const server = live.find((d) => d.id === row.serverId);
			const sending = server
				? await sendingOrPending(context.mail.ses, row.name)
				: null;
			// Record names are shown relative to the DNS zone, which for a
			// subdomain is its parent: that is what a DNS provider expects.
			const zone = await zoneOf(row.name);
			const verifyName = `${VERIFY_LABEL}.${row.name}`;
			return {
				id: row.id,
				name: row.name,
				zone,
				createdAt: row.createdAt,
				/** Active on the mail server. Until then only the ownership record matters. */
				active: Boolean(server),
				verification: {
					type: "TXT" as const,
					host: hostIn(verifyName, zone),
					name: verifyName,
					value: verifyValue(row.verifyToken),
				},
				catchAllAddress: server?.catchAllAddress ?? null,
				mailHost: server?.mailHost ?? null,
				addressCount: await addressCount(context.db, row.workspaceId, row.name),
				sending: sendingState(sending),
				providers: await detectProviders(row.name, zone, mailHost),
				// The same records, in the same order, as `check` returns.
				records: server
					? listedRecords(context.mail, server, row.name, sending).map(
							(record) => ({ ...record, host: hostIn(record.name, zone) }),
						)
					: [],
			};
		}),
	);
}

export type DomainItem = Awaited<ReturnType<typeof describeDomains>>[number];

/**
 * The records a domain needs at its DNS host now: the ownership record until
 * ownership is proven, then every record the mail server and Amazon SES list.
 */
async function recordsToPublish(
	context: { mail: MailConfig },
	row: DomainRow,
): Promise<DnsRecord[]> {
	const server = row.serverId
		? (await listDomains(adminClient(context.mail))).find(
				(d) => d.id === row.serverId,
			)
		: undefined;
	if (!server)
		return [
			{
				name: `${VERIFY_LABEL}.${row.name}`,
				host: VERIFY_LABEL,
				type: "TXT",
				value: verifyValue(row.verifyToken),
				priority: null,
				purpose: "Domain ownership",
				required: true,
			},
		];
	return listedRecords(
		context.mail,
		server,
		row.name,
		context.mail.ses ? await sendingDomain(context.mail.ses, row.name) : null,
	);
}

/**
 * Limits previews and applies with a pasted Cloudflare key, together, per
 * workspace: each makes several calls to Cloudflare, and a guided setup needs
 * a handful.
 */
const assertCloudflareRate = (workspaceId: string) =>
	assertRate(`cloudflare:${workspaceId}`, 20, 10 * 60_000);

/** A Cloudflare API token as Cloudflare issues it. */
const cloudflareKey = z
	.string()
	.trim()
	.regex(
		/^[A-Za-z0-9_-]{30,80}$/,
		"That doesn't look like a Cloudflare API token",
	);

const takenMessage = (name: string) =>
	`${name} is already set up on ${PRODUCT} by another account. If it is yours, contact support.`;

/** Refuses a name another workspace already runs on the mail server. */
async function assertNotRunElsewhere(
	db: Database,
	row: { name: string; workspaceId: string },
) {
	const [other] = await db
		.select({ id: domain.id })
		.from(domain)
		.where(
			and(
				eq(domain.name, row.name),
				isNotNull(domain.serverId),
				ne(domain.workspaceId, row.workspaceId),
			),
		)
		.limit(1);
	if (other)
		throw new ORPCError("CONFLICT", { message: takenMessage(row.name) });
}

const isUniqueViolation = (error: unknown): boolean => {
	for (let e = error; e instanceof Error; e = e.cause)
		if (e.message.includes("UNIQUE constraint failed")) return true;
	return false;
};

/**
 * Puts a claimed domain on the mail server once its owner has proven control
 * of it. Safe to run again after a failure at any point: a domain left on the
 * mail server by an earlier attempt is adopted. Never takes over a domain
 * another workspace runs; the database refuses a second active owner even
 * when two workspaces race.
 */
export async function activateDomain(
	db: Database,
	mail: MailConfig,
	row: { id: string; name: string; workspaceId: string },
) {
	await assertNotRunElsewhere(db, row);
	const admin = adminClient(mail);
	let serverId: string;
	try {
		serverId = await createDomain(admin, row.name);
	} catch (error) {
		const existing =
			error instanceof JmapError && error.status === 409
				? (await listDomains(admin)).find((d) => d.name === row.name)
				: undefined;
		if (!existing) throw error;
		serverId = existing.id;
	}
	try {
		await db
			.update(domain)
			.set({ serverId, verifiedAt: new Date() })
			.where(and(eq(domain.id, row.id), isNull(domain.serverId)));
	} catch (error) {
		if (isUniqueViolation(error))
			throw new ORPCError("CONFLICT", { message: takenMessage(row.name) });
		throw error;
	}
	// Register it with SES now so its DNS check starts early. The Domains page
	// retries when it lists the domain.
	if (mail.ses) {
		await sendingDomain(mail.ses, row.name).catch((error) =>
			console.error(`Amazon SES setup for ${row.name} failed`, error),
		);
	}
}

export const domainsRouter = {
	list: workspaceProcedure.handler(async ({ context }) =>
		describeDomains(
			context,
			await context.db
				.select()
				.from(domain)
				.where(eq(domain.workspaceId, context.workspace.id))
				.orderBy(asc(domain.createdAt)),
		),
	),

	/**
	 * What adding a domain would mean, before it is added: who runs its DNS
	 * and mail today, and whether it can be added here.
	 */
	inspect: workspaceProcedure
		.input(z.object({ name: domainName }))
		.handler(async ({ context, input }) => {
			const claims = await context.db
				.select({ workspaceId: domain.workspaceId, serverId: domain.serverId })
				.from(domain)
				.where(eq(domain.name, input.name));
			// A claim nobody has proven does not block anyone, and once another
			// workspace proves a name, this workspace's own claim cannot win.
			const availability: "available" | "yours" | "taken" = claims.some(
				(claim) => claim.serverId && claim.workspaceId !== context.workspace.id,
			)
				? "taken"
				: claims.some((claim) => claim.workspaceId === context.workspace.id)
					? "yours"
					: "available";
			const zone = await zoneOf(input.name);
			return {
				name: input.name,
				zone,
				availability,
				providers: await detectProviders(
					input.name,
					zone,
					await serviceMailHost(context.mail),
				),
			};
		}),

	/**
	 * Claims a domain. It stays inactive until ownership is verified. Claiming
	 * a name the workspace already has returns that claim.
	 */
	create: workspaceProcedure
		.input(z.object({ name: domainName }))
		.handler(async ({ context, input }) => {
			assertActive(context.workspace);
			const own = () =>
				context.db
					.select({ id: domain.id })
					.from(domain)
					.where(
						and(
							eq(domain.workspaceId, context.workspace.id),
							eq(domain.name, input.name),
						),
					)
					.limit(1);
			const [existing] = await own();
			if (existing) return { id: existing.id };
			await assertNotRunElsewhere(context.db, {
				name: input.name,
				workspaceId: context.workspace.id,
			});

			const plan = planFor(context.workspace.plan);
			const [used] = await context.db
				.select({ value: count() })
				.from(domain)
				.where(eq(domain.workspaceId, context.workspace.id));
			if ((used?.value ?? 0) >= plan.maxDomains) {
				throw new ORPCError("FORBIDDEN", {
					message: `Your plan includes ${plan.maxDomains} domains.`,
				});
			}
			await context.db
				.insert(domain)
				.values({
					id: crypto.randomUUID(),
					workspaceId: context.workspace.id,
					name: input.name,
					verifyToken: crypto.randomUUID().replaceAll("-", ""),
				})
				// A second request for the same name got there first.
				.onConflictDoNothing();
			const [created] = await own();
			if (!created) throw new Error(`Could not claim ${input.name}`);
			return { id: created.id };
		}),

	/**
	 * Checks the ownership record and, when it is there, activates the domain.
	 * A record that is not there yet is an answer, not an error.
	 */
	verify: workspaceProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }): Promise<{ verified: boolean }> => {
			const row = await findDomain(context.db, context.workspace.id, input.id);
			if (row.serverId) return { verified: true };
			assertActive(context.workspace);
			await assertNotRunElsewhere(context.db, row);
			const proven = await hasTxtRecord(
				`${VERIFY_LABEL}.${row.name}`,
				verifyValue(row.verifyToken),
			);
			if (!proven) return { verified: false };
			await activateDomain(context.db, context.mail, row);
			return { verified: true };
		}),

	/** Looks up every expected record in public DNS. */
	check: workspaceProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			const row = await findDomain(context.db, context.workspace.id, input.id);
			const checkedAt = new Date().toISOString();
			const server = row.serverId
				? (await listDomains(adminClient(context.mail))).find(
						(d) => d.id === row.serverId,
					)
				: undefined;
			// Until ownership is proven there is nothing to check yet.
			if (!server)
				return {
					verified: false,
					sending: null,
					records: [] as CheckedRecord[],
					checkedAt,
				};
			// Unlike `list`, an SES error fails the check: without SES's records
			// it cannot say the domain is verified.
			const sending = context.mail.ses
				? await sendingDomain(context.mail.ses, row.name)
				: null;
			const zone = await zoneOf(row.name);
			const expected = listedRecords(context.mail, server, row.name, sending);
			const checks = await checkRecords(expected);
			const records = expected.map(
				(record, i): CheckedRecord => ({
					...record,
					host: hostIn(record.name, zone),
					status: checks[i]?.status ?? "unknown",
					found: checks[i]?.found ?? [],
				}),
			);
			const required = records.filter((record) => record.required);
			return {
				verified:
					required.length > 0 &&
					required.every((record) => record.status === "verified"),
				sending: sendingState(sending),
				records,
				checkedAt,
			};
		}),

	/**
	 * How the records the domain needs now can be set without copying them:
	 * the DNS host's own one-click page, a pasted Cloudflare key, or by hand.
	 */
	autoSetup: workspaceProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }): Promise<AutoSetup> => {
			const row = await findDomain(context.db, context.workspace.id, input.id);
			const zone = await zoneOf(row.name);
			const step = row.serverId ? "dns" : "ownership";
			const providers = await detectProviders(
				row.name,
				zone,
				await serviceMailHost(context.mail),
			);
			const config = context.mail.domainConnect;
			// Cloudflare locks the MX records Email Routing adds until Email
			// Routing is off, which only its API can do, so those zones get the
			// key flow, which turns it off first.
			const routed =
				step === "dns" && providers.mail?.id === "cloudflare-email-routing";
			if (config && !routed) {
				// Any failure here, Amazon SES's included, leaves the other routes.
				const link = await recordsToPublish(context, row)
					.then((records) =>
						connectLink(config, {
							zone,
							domainName: row.name,
							records,
							redirectUri: `${context.mail.appUrl}/onboarding?step=${step}&domain=${row.id}&connected=1`,
						}),
					)
					.catch((error) => {
						console.error(
							`Domain Connect lookup for ${row.name} failed`,
							error,
						);
						return null;
					});
				if (link) return { kind: "connect", ...link };
			}
			return providers.dns?.id === "cloudflare"
				? { kind: "cloudflare-key", keyUrl: cloudflareKeyUrl(row.name) }
				: { kind: "manual" };
		}),

	/** What a pasted Cloudflare key would change in the domain's zone. Changes nothing. */
	cloudflarePreview: workspaceProcedure
		.input(z.object({ id: z.string(), key: cloudflareKey }))
		.handler(async ({ context, input }): Promise<CloudflarePreview> => {
			const row = await findDomain(context.db, context.workspace.id, input.id);
			assertCloudflareRate(context.workspace.id);
			return previewCloudflare(
				context.mail.cloudflareApi,
				input.key,
				row.name,
				await recordsToPublish(context, row),
			);
		}),

	/** Applies the domain's records in Cloudflare with a pasted key. The key is not kept. */
	cloudflareApply: workspaceProcedure
		.input(z.object({ id: z.string(), key: cloudflareKey }))
		.handler(async ({ context, input }): Promise<CloudflareApplied> => {
			const row = await findDomain(context.db, context.workspace.id, input.id);
			assertActive(context.workspace);
			assertCloudflareRate(context.workspace.id);
			return applyCloudflare(
				context.mail.cloudflareApi,
				input.key,
				row.name,
				await recordsToPublish(context, row),
			);
		}),

	/**
	 * The domain's records as a BIND zone file, for DNS hosts that import one.
	 * Before ownership is proven that is the ownership record alone.
	 */
	zoneFile: workspaceProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			const row = await findDomain(context.db, context.workspace.id, input.id);
			return {
				filename: `${row.name}.zone`,
				content: toZoneFile(row.name, await recordsToPublish(context, row)),
			};
		}),

	setCatchAll: workspaceProcedure
		.input(z.object({ id: z.string(), address: z.email().nullable() }))
		.handler(async ({ context, input }) => {
			const row = await findDomain(context.db, context.workspace.id, input.id);
			if (!row.serverId)
				throw new ORPCError("NOT_FOUND", {
					message: "Domain is not active yet",
				});
			if (input.address) {
				// Only one of the workspace's own addresses on this domain can catch its mail.
				const [target] = await context.db
					.select({ id: mailbox.id })
					.from(mailbox)
					.where(
						and(
							eq(mailbox.workspaceId, context.workspace.id),
							eq(mailbox.email, input.address),
						),
					)
					.limit(1);
				if (!target || !input.address.endsWith(`@${row.name}`)) {
					throw new ORPCError("BAD_REQUEST", {
						message: "Choose one of your addresses on this domain",
					});
				}
			}
			await setCatchAll(adminClient(context.mail), row.serverId, input.address);
		}),

	remove: workspaceProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			const row = await findDomain(context.db, context.workspace.id, input.id);
			if (
				(await addressCount(context.db, context.workspace.id, row.name)) > 0
			) {
				throw new ORPCError("CONFLICT", {
					message: "Remove the addresses on this domain before removing it",
				});
			}
			if (row.serverId)
				await deleteDomain(adminClient(context.mail), row.serverId);
			await context.db.delete(domain).where(eq(domain.id, row.id));
		}),
};

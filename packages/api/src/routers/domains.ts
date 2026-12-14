import { mailbox } from "@mail/db/schema/mail";
import { domain } from "@mail/db/schema/workspace";
import {
	createDomain,
	type DnsRecord,
	deleteDomain,
	listDomains,
	setCatchAll,
} from "@mail/jmap/admin";
import { JmapError } from "@mail/jmap/client";
import { ORPCError } from "@orpc/server";
import { and, asc, count, eq, like } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { checkRecords, hasTxtRecord, hostIn, zoneOf } from "../dns";
import { workspaceProcedure } from "../index";
import { assertActive } from "../limits";
import { adminClient } from "../mail";
import { planFor, VERIFY_LABEL, verifyValue } from "../plans";
import { type SendingDomain, type SesConfig, sendingDomain } from "../ses";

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
) {
	// Autoconfig and MTA-STS records need HTTPS endpoints on the customer's
	// domain that the service does not provide, so they are not offered.
	const own = records.filter(
		(record) =>
			inside(record.name, domainName) &&
			(record.required || record.purpose === "TLS reporting"),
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

export const domainsRouter = {
	list: workspaceProcedure.handler(async ({ context }) => {
		const rows = await context.db
			.select()
			.from(domain)
			.where(eq(domain.workspaceId, context.workspace.id))
			.orderBy(asc(domain.createdAt));
		if (rows.length === 0) return [];

		const live = rows.some((row) => row.serverId)
			? await listDomains(adminClient(context.mail))
			: [];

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
					addressCount: await addressCount(
						context.db,
						context.workspace.id,
						row.name,
					),
					sending: sendingState(sending),
					// The page pairs these with `check`'s statuses by position: the
					// mail server's records first, then SES's.
					records: server
						? [
								...customerRecords(server.mailHost, row.name, server.records),
								...(sending?.records ?? []),
							].map((record) => ({
								...record,
								host: hostIn(record.name, zone),
							}))
						: [],
				};
			}),
		);
	}),

	/** Claims a domain. It stays inactive until ownership is verified. */
	create: workspaceProcedure
		.input(
			z.object({
				name: z
					.string()
					.trim()
					.toLowerCase()
					.regex(
						/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/,
						"Enter a domain like example.com",
					),
			}),
		)
		.handler(async ({ context, input }) => {
			assertActive(context.workspace);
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
			const [taken] = await context.db
				.select({ id: domain.id })
				.from(domain)
				.where(eq(domain.name, input.name))
				.limit(1);
			if (taken) {
				throw new ORPCError("CONFLICT", {
					message: `${input.name} is already set up here. If it is yours, contact support.`,
				});
			}
			const id = crypto.randomUUID();
			await context.db.insert(domain).values({
				id,
				workspaceId: context.workspace.id,
				name: input.name,
				verifyToken: crypto.randomUUID().replaceAll("-", ""),
			});
			return { id };
		}),

	/** Checks the ownership record and, when it is there, activates the domain. */
	verify: workspaceProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			const row = await findDomain(context.db, context.workspace.id, input.id);
			if (row.serverId) return { active: true };
			assertActive(context.workspace);

			const proven = await hasTxtRecord(
				`${VERIFY_LABEL}.${row.name}`,
				verifyValue(row.verifyToken),
			);
			if (!proven) return { active: false };

			const admin = adminClient(context.mail);
			let serverId: string;
			try {
				serverId = await createDomain(admin, row.name);
			} catch (error) {
				// Left over on the mail server from an earlier attempt: adopt it.
				const existing =
					error instanceof JmapError && error.status === 409
						? (await listDomains(admin)).find((d) => d.name === row.name)
						: undefined;
				if (!existing) throw error;
				serverId = existing.id;
			}
			await context.db
				.update(domain)
				.set({ serverId, verifiedAt: new Date() })
				.where(eq(domain.id, row.id));
			// Register it with SES now so its DNS check starts early. The Domains
			// page retries when it lists the domain.
			if (context.mail.ses) {
				await sendingDomain(context.mail.ses, row.name).catch((error) =>
					console.error(`Amazon SES setup for ${row.name} failed`, error),
				);
			}
			return { active: true };
		}),

	/** Looks up every expected record in public DNS. */
	check: workspaceProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			const row = await findDomain(context.db, context.workspace.id, input.id);
			const server = row.serverId
				? (await listDomains(adminClient(context.mail))).find(
						(d) => d.id === row.serverId,
					)
				: undefined;
			if (!server)
				throw new ORPCError("NOT_FOUND", {
					message: "Domain is not active yet",
				});
			// Unlike `list`, an SES error fails the check: without SES's records
			// it cannot say the domain is verified.
			const sending = context.mail.ses
				? await sendingDomain(context.mail.ses, row.name)
				: null;
			const records = [
				...customerRecords(server.mailHost, row.name, server.records),
				...(sending?.records ?? []),
			];
			const statuses = await checkRecords(records);
			const required = records
				.map((r, i) => (r.required ? statuses[i] : null))
				.filter(Boolean);
			return {
				statuses,
				verified:
					required.length > 0 &&
					required.every((status) => status === "verified"),
				sending: sendingState(sending),
				checkedAt: new Date().toISOString(),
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

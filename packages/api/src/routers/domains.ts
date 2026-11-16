import {
	createDomain,
	type DnsRecord,
	deleteDomain,
	listAccounts,
	listDomains,
	setCatchAll,
} from "@mail/jmap/admin";
import { ORPCError } from "@orpc/server";
import { z } from "zod";

import { checkRecords } from "../dns";
import { protectedProcedure } from "../index";
import { adminClient } from "../mail";

/** Stalwart's zone omits the address record for the mail host itself. */
function withHostRecord(
	mailHost: string | null,
	domain: string,
	records: DnsRecord[],
): DnsRecord[] {
	if (!mailHost) return records;
	const host = mailHost.endsWith(`.${domain}`)
		? mailHost.slice(0, -domain.length - 1)
		: mailHost;
	return [
		{
			name: mailHost,
			host,
			type: "A",
			value: "Your server's IP address",
			priority: null,
			purpose: "Mail server address",
			required: true,
		},
		...records,
	];
}

export const domainsRouter = {
	list: protectedProcedure.handler(async ({ context }) => {
		const admin = adminClient(context.mail);
		const [domains, accounts] = await Promise.all([
			listDomains(admin),
			listAccounts(admin),
		]);
		return domains.map((domain) => ({
			id: domain.id,
			name: domain.name,
			enabled: domain.enabled,
			catchAllAddress: domain.catchAllAddress,
			createdAt: domain.createdAt,
			mailHost: domain.mailHost,
			addressCount: accounts.filter((a) => a.domainId === domain.id && !a.admin)
				.length,
			records: withHostRecord(domain.mailHost, domain.name, domain.records),
		}));
	}),

	/** Looks up every expected record in public DNS. */
	check: protectedProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			const domain = (await listDomains(adminClient(context.mail))).find(
				(d) => d.id === input.id,
			);
			if (!domain)
				throw new ORPCError("NOT_FOUND", { message: "Domain not found" });
			const records = withHostRecord(
				domain.mailHost,
				domain.name,
				domain.records,
			);
			const statuses = await checkRecords(records);
			const required = records
				.map((r, i) => (r.required ? statuses[i] : null))
				.filter(Boolean);
			return {
				statuses,
				verified:
					required.length > 0 &&
					required.every((status) => status === "verified"),
				checkedAt: new Date().toISOString(),
			};
		}),

	create: protectedProcedure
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
			const id = await createDomain(adminClient(context.mail), input.name);
			return { id };
		}),

	setCatchAll: protectedProcedure
		.input(z.object({ id: z.string(), address: z.email().nullable() }))
		.handler(async ({ context, input }) => {
			await setCatchAll(adminClient(context.mail), input.id, input.address);
		}),

	remove: protectedProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			const admin = adminClient(context.mail);
			const accounts = await listAccounts(admin);
			if (accounts.some((a) => a.domainId === input.id)) {
				throw new ORPCError("CONFLICT", {
					message: "Remove the addresses on this domain before removing it",
				});
			}
			await deleteDomain(admin, input.id);
		}),
};

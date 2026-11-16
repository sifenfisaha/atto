import { mailbox } from "@mail/db/schema/mail";
import { domain } from "@mail/db/schema/workspace";
import {
	createAccount,
	deleteAccount,
	listAccounts,
	setAliases,
	setDisplayName,
} from "@mail/jmap/admin";
import { generatePassword, sealSecret } from "@mail/jmap/crypto";
import { ORPCError } from "@orpc/server";
import { and, asc, count, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { workspaceProcedure } from "../index";
import { assertActive } from "../limits";
import { adminClient, findWorkspaceMailbox } from "../mail";
import { planFor } from "../plans";

const localPart = z
	.string()
	.trim()
	.toLowerCase()
	.regex(
		/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/,
		"Use letters, numbers, dots, dashes or underscores",
	);

/** The workspace's active domains: the only ones it may create addresses on. */
async function activeDomains(db: Context["db"], workspaceId: string) {
	return db
		.select()
		.from(domain)
		.where(
			and(eq(domain.workspaceId, workspaceId), isNotNull(domain.serverId)),
		);
}

export const addressesRouter = {
	list: workspaceProcedure.handler(async ({ context }) => {
		const rows = await context.db
			.select()
			.from(mailbox)
			.where(eq(mailbox.workspaceId, context.workspace.id))
			.orderBy(asc(mailbox.sortOrder), asc(mailbox.createdAt));
		if (rows.length === 0) return [];

		// Aliases and usage live on the mail server; degrade gracefully without it.
		const [accounts, domains] = await Promise.all([
			listAccounts(adminClient(context.mail)).catch(() => []),
			activeDomains(context.db, context.workspace.id),
		]);
		const byServerId = new Map(domains.map((d) => [d.serverId, d]));

		return rows.map((row) => {
			const account = accounts.find((a) => a.id === row.accountId);
			return {
				id: row.id,
				email: row.email,
				displayName: row.displayName,
				image: row.image,
				createdAt: row.createdAt,
				usedBytes: account?.usedBytes ?? 0,
				aliases: (account?.aliases ?? []).flatMap((alias) => {
					const owner = byServerId.get(alias.domainId);
					return owner
						? [
								{
									name: alias.name,
									domainId: owner.id,
									email: `${alias.name}@${owner.name}`,
								},
							]
						: [];
				}),
			};
		});
	}),

	create: workspaceProcedure
		.input(
			z.object({
				name: localPart,
				domainId: z.string().min(1),
				displayName: z.string().trim().min(1).max(80),
			}),
		)
		.handler(async ({ context, input }) => {
			assertActive(context.workspace);
			const plan = planFor(context.workspace.plan);
			const [used] = await context.db
				.select({ value: count() })
				.from(mailbox)
				.where(eq(mailbox.workspaceId, context.workspace.id));
			if ((used?.value ?? 0) >= plan.maxAddresses) {
				throw new ORPCError("FORBIDDEN", {
					message: `Your plan includes ${plan.maxAddresses} addresses. Remove one, or use an alias instead.`,
				});
			}

			const owner = (
				await activeDomains(context.db, context.workspace.id)
			).find((d) => d.id === input.domainId);
			if (!owner?.serverId)
				throw new ORPCError("NOT_FOUND", { message: "Domain not found" });

			const admin = adminClient(context.mail);
			const email = `${input.name}@${owner.name}`;
			const password = generatePassword();
			const accountId = await createAccount(admin, {
				name: input.name,
				domainId: owner.serverId,
				displayName: input.displayName,
				password,
				quotaBytes: plan.storageBytes,
			});

			const id = crypto.randomUUID();
			try {
				await context.db.insert(mailbox).values({
					id,
					userId: context.session.user.id,
					workspaceId: context.workspace.id,
					email,
					displayName: input.displayName,
					accountId,
					secret: sealSecret(password, context.mail.secretKey),
				});
			} catch (error) {
				// Do not leave an account nobody holds the password for.
				await deleteAccount(admin, accountId).catch(() => undefined);
				throw error;
			}
			return { id, email };
		}),

	rename: workspaceProcedure
		.input(
			z.object({
				id: z.string(),
				displayName: z.string().trim().min(1).max(80),
			}),
		)
		.handler(async ({ context, input }) => {
			const row = await findWorkspaceMailbox(
				context.db,
				context.workspace.id,
				input.id,
			);
			await setDisplayName(
				adminClient(context.mail),
				row.accountId,
				input.displayName,
			);
			await context.db
				.update(mailbox)
				.set({ displayName: input.displayName })
				.where(eq(mailbox.id, row.id));
		}),

	setAliases: workspaceProcedure
		.input(
			z.object({
				id: z.string(),
				aliases: z
					.array(z.object({ name: localPart, domainId: z.string().min(1) }))
					.max(50),
			}),
		)
		.handler(async ({ context, input }) => {
			const row = await findWorkspaceMailbox(
				context.db,
				context.workspace.id,
				input.id,
			);
			const domains = await activeDomains(context.db, context.workspace.id);
			// An alias may only sit on one of the workspace's own domains.
			const aliases = input.aliases.map((alias) => {
				const owner = domains.find((d) => d.id === alias.domainId);
				if (!owner?.serverId)
					throw new ORPCError("NOT_FOUND", { message: "Domain not found" });
				return { name: alias.name, domainId: owner.serverId };
			});
			await setAliases(adminClient(context.mail), row.accountId, aliases);
		}),

	/** Deletes the address and all of its mail from the server. */
	remove: workspaceProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			const row = await findWorkspaceMailbox(
				context.db,
				context.workspace.id,
				input.id,
			);
			await deleteAccount(adminClient(context.mail), row.accountId);
			await context.db.delete(mailbox).where(eq(mailbox.id, row.id));
		}),
};

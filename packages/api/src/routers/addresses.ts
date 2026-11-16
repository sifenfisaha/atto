import { user } from "@mail/db/schema/auth";
import { mailbox } from "@mail/db/schema/mail";
import {
	createAccount,
	deleteAccount,
	listAccounts,
	listDomains,
	setAliases,
	setDisplayName,
} from "@mail/jmap/admin";
import { generatePassword, sealSecret } from "@mail/jmap/crypto";
import { ORPCError } from "@orpc/server";
import { asc, count, eq } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure, publicProcedure } from "../index";
import { adminClient, findMailbox } from "../mail";

const localPart = z
	.string()
	.trim()
	.toLowerCase()
	.regex(
		/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/,
		"Use letters, numbers, dots, dashes or underscores",
	);

export const setupRouter = {
	/** Whether the owner account exists yet (decides sign-up vs sign-in). */
	status: publicProcedure.handler(async ({ context }) => {
		const [row] = await context.db.select({ value: count() }).from(user);
		return { hasOwner: (row?.value ?? 0) > 0 };
	}),
};

export const addressesRouter = {
	list: protectedProcedure.handler(async ({ context }) => {
		const rows = await context.db
			.select()
			.from(mailbox)
			.where(eq(mailbox.userId, context.session.user.id))
			.orderBy(asc(mailbox.sortOrder), asc(mailbox.createdAt));
		if (rows.length === 0) return [];

		// Aliases and usage live on the mail server; degrade gracefully without it.
		const admin = adminClient(context.mail);
		const [accounts, domains] = await Promise.all([
			listAccounts(admin).catch(() => []),
			listDomains(admin).catch(() => []),
		]);
		const domainName = new Map(domains.map((d) => [d.id, d.name]));

		return rows.map((row) => {
			const account = accounts.find((a) => a.id === row.accountId);
			return {
				id: row.id,
				email: row.email,
				displayName: row.displayName,
				createdAt: row.createdAt,
				usedBytes: account?.usedBytes ?? 0,
				aliases: (account?.aliases ?? []).map((alias) => ({
					name: alias.name,
					domainId: alias.domainId,
					email: `${alias.name}@${domainName.get(alias.domainId) ?? "?"}`,
				})),
			};
		});
	}),

	create: protectedProcedure
		.input(
			z.object({
				name: localPart,
				domainId: z.string().min(1),
				displayName: z.string().trim().min(1).max(80),
			}),
		)
		.handler(async ({ context, input }) => {
			const admin = adminClient(context.mail);
			const domain = (await listDomains(admin)).find(
				(d) => d.id === input.domainId,
			);
			if (!domain)
				throw new ORPCError("NOT_FOUND", { message: "Domain not found" });

			const email = `${input.name}@${domain.name}`;
			const password = generatePassword();
			const accountId = await createAccount(admin, {
				name: input.name,
				domainId: domain.id,
				displayName: input.displayName,
				password,
			});

			const id = crypto.randomUUID();
			try {
				await context.db.insert(mailbox).values({
					id,
					userId: context.session.user.id,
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

	rename: protectedProcedure
		.input(
			z.object({
				id: z.string(),
				displayName: z.string().trim().min(1).max(80),
			}),
		)
		.handler(async ({ context, input }) => {
			const row = await findMailbox(
				context.db,
				context.session.user.id,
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

	setAliases: protectedProcedure
		.input(
			z.object({
				id: z.string(),
				aliases: z
					.array(z.object({ name: localPart, domainId: z.string().min(1) }))
					.max(50),
			}),
		)
		.handler(async ({ context, input }) => {
			const row = await findMailbox(
				context.db,
				context.session.user.id,
				input.id,
			);
			await setAliases(adminClient(context.mail), row.accountId, input.aliases);
		}),

	/** Deletes the address and all of its mail from the server. */
	remove: protectedProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			const row = await findMailbox(
				context.db,
				context.session.user.id,
				input.id,
			);
			await deleteAccount(adminClient(context.mail), row.accountId);
			await context.db.delete(mailbox).where(eq(mailbox.id, row.id));
		}),
};

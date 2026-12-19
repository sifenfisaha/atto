import type { Database } from "@mail/db";
import { mailbox } from "@mail/db/schema/mail";
import { domain, workspace, workspaceMember } from "@mail/db/schema/workspace";
import { receivedSince } from "@mail/jmap/mail";
import { and, asc, count, eq, isNull, like } from "drizzle-orm";
import { z } from "zod";

import { workspaceProcedure } from "../index";
import { findWorkspaceMailbox, mailClient, sendFromWorkspace } from "../mail";
import { PRODUCT, planFor } from "../plans";
import { describeDomains } from "./domains";

/**
 * Whether the user's workspace still has to go through guided setup. For the
 * server components that send a new account there.
 */
export async function onboardingRequired(
	db: Database,
	userId: string,
): Promise<boolean> {
	const [row] = await db
		.select({ onboardedAt: workspace.onboardedAt })
		.from(workspaceMember)
		.innerJoin(workspace, eq(workspace.id, workspaceMember.workspaceId))
		.where(eq(workspaceMember.userId, userId))
		.orderBy(asc(workspaceMember.createdAt))
		.limit(1);
	return row ? row.onboardedAt === null : false;
}

const onboardedAt = async (db: Database, workspaceId: string) => {
	const [row] = await db
		.select({ onboardedAt: workspace.onboardedAt })
		.from(workspace)
		.where(eq(workspace.id, workspaceId))
		.limit(1);
	return row?.onboardedAt ?? null;
};

export const onboardingRouter = {
	/**
	 * Everything guided setup needs to pick its step: the workspace's first
	 * domain and the addresses on it.
	 */
	state: workspaceProcedure.handler(async ({ context }) => {
		const { user } = context.session;
		const [first] = await context.db
			.select()
			.from(domain)
			.where(eq(domain.workspaceId, context.workspace.id))
			.orderBy(asc(domain.createdAt))
			.limit(1);
		const [[described], addresses, [used], finished] = await Promise.all([
			describeDomains(context, first ? [first] : []),
			first
				? context.db
						.select({
							id: mailbox.id,
							email: mailbox.email,
							displayName: mailbox.displayName,
						})
						.from(mailbox)
						.where(
							and(
								eq(mailbox.workspaceId, context.workspace.id),
								like(mailbox.email, `%@${first.name}`),
							),
						)
						.orderBy(asc(mailbox.sortOrder), asc(mailbox.createdAt))
				: [],
			context.db
				.select({ value: count() })
				.from(mailbox)
				.where(eq(mailbox.workspaceId, context.workspace.id)),
			onboardedAt(context.db, context.workspace.id),
		]);
		return {
			user: {
				name: user.name,
				firstName: user.name.trim().split(/\s+/)[0] ?? "",
				email: user.email,
			},
			onboardedAt: finished,
			domain: described ?? null,
			addresses,
			limits: {
				maxAddresses: planFor(context.workspace.plan).maxAddresses,
				addressesUsed: used?.value ?? 0,
			},
		};
	}),

	/** Marks guided setup as done. Finishing again keeps the first time. */
	complete: workspaceProcedure.handler(async ({ context }) => {
		await context.db
			.update(workspace)
			.set({ onboardedAt: new Date() })
			.where(
				and(
					eq(workspace.id, context.workspace.id),
					isNull(workspace.onboardedAt),
				),
			);
		return {
			onboardedAt: (await onboardedAt(
				context.db,
				context.workspace.id,
			)) as Date,
		};
	}),

	/**
	 * The newest message from someone else that reached the address after
	 * `since`, or null while none has. Polled during the test step. `junk` is
	 * true when the spam filter filed it in Junk: it still arrived, but the
	 * person should know where to find it.
	 */
	inbox: workspaceProcedure
		.input(z.object({ addressId: z.string(), since: z.date() }))
		.handler(async ({ context, input }) => {
			const address = await findWorkspaceMailbox(
				context.db,
				context.workspace.id,
				input.addressId,
			);
			const client = await mailClient(
				context,
				context.session.user.id,
				address.id,
			);
			const own = address.email.toLowerCase();
			const message = (await receivedSince(client, input.since)).find(
				(email) => email.from[0] && email.from[0].email.toLowerCase() !== own,
			);
			return {
				message: message
					? {
							from: {
								name: message.from[0]?.name ?? null,
								email: message.from[0]?.email ?? "",
							},
							subject: message.subject,
							receivedAt: message.receivedAt,
							junk: message.junk,
						}
					: null,
			};
		}),

	/**
	 * Sends a short test message from one of the workspace's addresses, under
	 * the same limits and checks as any other message. It asks for a reply, so
	 * one answer proves mail works both ways.
	 */
	sendTest: workspaceProcedure
		.input(z.object({ addressId: z.string(), to: z.email().max(254) }))
		.handler(async ({ context, input }) => {
			const sender = await findWorkspaceMailbox(
				context.db,
				context.workspace.id,
				input.addressId,
			);
			const domainName = sender.email.slice(sender.email.indexOf("@") + 1);
			await sendFromWorkspace(
				{ ...context, userId: context.session.user.id },
				sender,
				{
					to: [{ name: null, email: input.to }],
					subject: `Test from ${sender.email}`,
					text: [
						"Hi,",
						"",
						`This is a test from ${sender.email}, sent while setting up ${domainName} on ${PRODUCT}. If you are reading it, sending works.`,
						"",
						`Now reply to this email. When your reply shows up in the ${PRODUCT} inbox, receiving works too.`,
						"",
						PRODUCT,
					].join("\n"),
				},
			);
			return { sent: true as const };
		}),
};

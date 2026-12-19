import { listDomains } from "@mail/jmap/admin";
import {
	createFolder,
	deleteFolder,
	destroyEmails,
	emptyFolder,
	getThread,
	listFolders,
	listThreads,
	renameFolder,
	saveDraft,
	sendEmail,
	updateThreads,
} from "@mail/jmap/mail";
import { ORPCError } from "@orpc/server";
import { z } from "zod";

import type { MailConfig } from "../context";
import { protectedProcedure, workspaceProcedure } from "../index";
import { assertCanSend, recordSend } from "../limits";
import { adminClient, findWorkspaceMailbox, mailClient } from "../mail";
import { sendingDomain } from "../ses";

const address = z.object({ name: z.string().nullable(), email: z.email() });

const outgoing = z.object({
	mailboxId: z.string(),
	from: z.email().optional(),
	to: z.array(address).max(100),
	cc: z.array(address).max(100).optional(),
	bcc: z.array(address).max(100).optional(),
	subject: z.string().max(998),
	text: z.string().max(2_000_000),
	inReplyTo: z.array(z.string()).optional(),
	references: z.array(z.string()).optional(),
	attachments: z
		.array(z.object({ blobId: z.string(), name: z.string(), type: z.string() }))
		.max(50)
		.optional(),
	draftId: z.string().optional(),
});

const domainOf = (email: string) =>
	email.slice(email.lastIndexOf("@") + 1).toLowerCase();

/**
 * Mail to other providers leaves through Amazon SES, which rejects a sender
 * whose domain it has not verified. Refuse here, with a reason, instead of
 * leaving the sender a bounce. Mail between domains on the mail server stays
 * local and is never refused.
 */
async function assertCanReachOutside(
	mail: MailConfig,
	from: string,
	recipients: string[],
) {
	if (!mail.ses) return;
	const local = new Set(
		(await listDomains(adminClient(mail))).map((d) => d.name),
	);
	if (recipients.every((email) => local.has(domainOf(email)))) return;
	const name = domainOf(from);
	try {
		if ((await sendingDomain(mail.ses, name)).ready) return;
	} catch (error) {
		// SES's API being unavailable says nothing about sending: let it through.
		console.error(`Amazon SES lookup for ${name} failed`, error);
		return;
	}
	throw new ORPCError("PRECONDITION_FAILED", {
		message: `${name} can't send to other providers yet. Add its DKIM records on the Domains page. Sending starts once Amazon SES has found them.`,
	});
}

const client = (
	context: Parameters<typeof mailClient>[0] & {
		session: { user: { id: string } };
	},
	id: string,
) => mailClient(context, context.session.user.id, id);

export const mailRouter = {
	folders: protectedProcedure
		.input(z.object({ mailboxId: z.string() }))
		.handler(async ({ context, input }) =>
			listFolders(await client(context, input.mailboxId)),
		),

	threads: protectedProcedure
		.input(
			z.object({
				mailboxId: z.string(),
				folderId: z.string().optional(),
				starred: z.boolean().optional(),
				unread: z.boolean().optional(),
				query: z.string().max(500).optional(),
				excludeFolderIds: z.array(z.string()).optional(),
				position: z.number().int().min(0).default(0),
				limit: z.number().int().min(1).max(100).default(50),
			}),
		)
		.handler(async ({ context, input }) =>
			listThreads(
				await client(context, input.mailboxId),
				{
					mailboxId: input.folderId,
					starred: input.starred,
					unread: input.unread,
					query: input.query,
					excludeMailboxIds: input.excludeFolderIds,
				},
				{ position: input.position, limit: input.limit },
			),
		),

	thread: protectedProcedure
		.input(z.object({ mailboxId: z.string(), threadId: z.string() }))
		.handler(async ({ context, input }) =>
			getThread(await client(context, input.mailboxId), input.threadId),
		),

	send: workspaceProcedure
		.input(outgoing)
		.handler(async ({ context, input }) => {
			const { mailboxId, ...email } = input;
			// The address must belong to the caller's workspace, whose limits apply.
			const sender = await findWorkspaceMailbox(
				context.db,
				context.workspace.id,
				mailboxId,
			);
			const recipients =
				email.to.length + (email.cc?.length ?? 0) + (email.bcc?.length ?? 0);
			await assertCanSend(context.db, context.workspace, mailboxId, recipients);
			await assertCanReachOutside(
				context.mail,
				email.from ?? sender.email,
				[...email.to, ...(email.cc ?? []), ...(email.bcc ?? [])].map(
					(recipient) => recipient.email,
				),
			);
			const id = await sendEmail(await client(context, mailboxId), email);
			await recordSend(context.db, context.workspace.id, mailboxId, recipients);
			return { id };
		}),

	saveDraft: protectedProcedure
		.input(outgoing)
		.handler(async ({ context, input }) => {
			const { mailboxId, ...email } = input;
			return { id: await saveDraft(await client(context, mailboxId), email) };
		}),

	update: protectedProcedure
		.input(
			z.object({
				mailboxId: z.string(),
				threadIds: z.array(z.string()).min(1).max(200),
				action: z.enum([
					"read",
					"unread",
					"star",
					"unstar",
					"archive",
					"inbox",
					"trash",
					"spam",
					"delete",
				]),
				fromFolderId: z.string().optional(),
			}),
		)
		.handler(async ({ context, input }) => {
			await updateThreads(
				await client(context, input.mailboxId),
				input.threadIds,
				input.action,
				input.fromFolderId,
			);
		}),

	/** Permanently deletes single messages, e.g. a discarded draft. */
	destroy: protectedProcedure
		.input(
			z.object({
				mailboxId: z.string(),
				emailIds: z.array(z.string()).min(1).max(200),
			}),
		)
		.handler(async ({ context, input }) => {
			await destroyEmails(
				await client(context, input.mailboxId),
				input.emailIds,
			);
		}),

	createFolder: protectedProcedure
		.input(
			z.object({
				mailboxId: z.string(),
				name: z.string().trim().min(1).max(100),
			}),
		)
		.handler(async ({ context, input }) => ({
			id: await createFolder(
				await client(context, input.mailboxId),
				input.name,
			),
		})),

	renameFolder: protectedProcedure
		.input(
			z.object({
				mailboxId: z.string(),
				folderId: z.string(),
				name: z.string().trim().min(1).max(100),
			}),
		)
		.handler(async ({ context, input }) => {
			await renameFolder(
				await client(context, input.mailboxId),
				input.folderId,
				input.name,
			);
		}),

	deleteFolder: protectedProcedure
		.input(z.object({ mailboxId: z.string(), folderId: z.string() }))
		.handler(async ({ context, input }) => {
			await deleteFolder(
				await client(context, input.mailboxId),
				input.folderId,
			);
		}),

	emptyFolder: protectedProcedure
		.input(z.object({ mailboxId: z.string(), folderId: z.string() }))
		.handler(async ({ context, input }) => {
			await emptyFolder(await client(context, input.mailboxId), input.folderId);
		}),
};

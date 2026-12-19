import type { Database } from "@mail/db";
import { mailbox } from "@mail/db/schema/mail";
import { workspaceMember } from "@mail/db/schema/workspace";
import { listDomains } from "@mail/jmap/admin";
import { JmapClient } from "@mail/jmap/client";
import { openSecret } from "@mail/jmap/crypto";
import { type OutgoingEmail, sendEmail } from "@mail/jmap/mail";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";

import type { MailConfig } from "./context";
import { assertCanSend, recordSend, type WorkspaceState } from "./limits";
import { sendingDomain } from "./ses";

export function adminClient(mail: MailConfig) {
	return new JmapClient({
		baseUrl: mail.url,
		username: mail.adminUser,
		password: mail.adminPassword,
	});
}

/** Finds an address the user may open: one in a workspace they belong to. */
export async function findMailbox(
	db: Database,
	userId: string,
	mailboxId: string,
) {
	const [row] = await db
		.select({ mailbox })
		.from(mailbox)
		.innerJoin(
			workspaceMember,
			eq(workspaceMember.workspaceId, mailbox.workspaceId),
		)
		.where(and(eq(mailbox.id, mailboxId), eq(workspaceMember.userId, userId)))
		.limit(1);
	if (!row) throw new ORPCError("NOT_FOUND", { message: "Address not found" });
	return row.mailbox;
}

/** Finds an address inside one workspace, for managing it. */
export async function findWorkspaceMailbox(
	db: Database,
	workspaceId: string,
	mailboxId: string,
) {
	const [row] = await db
		.select()
		.from(mailbox)
		.where(and(eq(mailbox.id, mailboxId), eq(mailbox.workspaceId, workspaceId)))
		.limit(1);
	if (!row) throw new ORPCError("NOT_FOUND", { message: "Address not found" });
	return row;
}

/** Opens a mail session for one of the signed-in user's addresses. */
export async function mailClient(
	ctx: { db: Database; mail: MailConfig },
	userId: string,
	mailboxId: string,
) {
	const row = await findMailbox(ctx.db, userId, mailboxId);
	return new JmapClient({
		baseUrl: ctx.mail.url,
		username: row.email,
		password: openSecret(row.secret, ctx.mail.secretKey),
	});
}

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

/**
 * Sends a message from one of a workspace's addresses. Every send a customer
 * makes goes through here, so the workspace's limits always apply and the
 * message counts against them.
 */
export async function sendFromWorkspace(
	ctx: {
		db: Database;
		mail: MailConfig;
		workspace: WorkspaceState;
		userId: string;
	},
	sender: { id: string; email: string },
	email: OutgoingEmail,
) {
	const recipients = [...email.to, ...(email.cc ?? []), ...(email.bcc ?? [])];
	await assertCanSend(ctx.db, ctx.workspace, sender.id, recipients.length);
	await assertCanReachOutside(
		ctx.mail,
		email.from ?? sender.email,
		recipients.map((recipient) => recipient.email),
	);
	const id = await sendEmail(
		await mailClient(ctx, ctx.userId, sender.id),
		email,
	);
	await recordSend(ctx.db, ctx.workspace.id, sender.id, recipients.length);
	return id;
}

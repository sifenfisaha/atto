import type { Database } from "@mail/db";
import { mailbox } from "@mail/db/schema/mail";
import { workspaceMember } from "@mail/db/schema/workspace";
import { JmapClient } from "@mail/jmap/client";
import { openSecret } from "@mail/jmap/crypto";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";

import type { MailConfig } from "./context";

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

import type { Database } from "@mail/db";
import { mailbox } from "@mail/db/schema/mail";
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

export async function findMailbox(
	db: Database,
	userId: string,
	mailboxId: string,
) {
	const [row] = await db
		.select()
		.from(mailbox)
		.where(and(eq(mailbox.id, mailboxId), eq(mailbox.userId, userId)))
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

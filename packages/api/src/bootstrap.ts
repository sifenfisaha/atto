import type { Database } from "@mail/db";
import { user } from "@mail/db/schema/auth";
import { mailbox } from "@mail/db/schema/mail";
import {
	domain,
	platformAdmin,
	workspace,
	workspaceMember,
} from "@mail/db/schema/workspace";
import { listDomains } from "@mail/jmap/admin";
import { asc, eq, isNull } from "drizzle-orm";

import type { MailConfig } from "./context";
import { adminClient } from "./mail";

/**
 * Brings an install from before workspaces existed up to date: the original
 * owner becomes the service operator with an internal workspace, and their
 * addresses and domains move into it. Does nothing once that has happened.
 */
export async function ensureWorkspaces(db: Database, mail: MailConfig) {
	const [first] = await db
		.select()
		.from(user)
		.orderBy(asc(user.createdAt))
		.limit(1);
	if (!first) return;

	const [member] = await db
		.select()
		.from(workspaceMember)
		.where(eq(workspaceMember.userId, first.id))
		.limit(1);
	let workspaceId = member?.workspaceId;
	if (!workspaceId) {
		workspaceId = crypto.randomUUID();
		await db.insert(workspace).values({
			id: workspaceId,
			name: `${first.name} workspace`,
			plan: "internal",
			// It predates guided setup and is already in use.
			onboardedAt: new Date(),
		});
		await db
			.insert(workspaceMember)
			.values({ workspaceId, userId: first.id, role: "owner" });
		await db
			.insert(platformAdmin)
			.values({ userId: first.id })
			.onConflictDoNothing();
	}

	const orphans = await db
		.select()
		.from(mailbox)
		.where(isNull(mailbox.workspaceId));
	if (orphans.length === 0) return;
	await db
		.update(mailbox)
		.set({ workspaceId })
		.where(isNull(mailbox.workspaceId));

	// Their domains are already live on the mail server, so record them as verified.
	const names = new Set(orphans.map((row) => row.email.split("@")[1] ?? ""));
	const live = await listDomains(adminClient(mail));
	for (const name of names) {
		const match = live.find((d) => d.name === name);
		if (!match) continue;
		await db
			.insert(domain)
			.values({
				id: crypto.randomUUID(),
				workspaceId,
				name,
				verifyToken: crypto.randomUUID().replaceAll("-", ""),
				verifiedAt: new Date(),
				serverId: match.id,
			})
			.onConflictDoNothing();
	}
}

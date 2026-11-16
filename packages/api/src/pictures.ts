import type { Database } from "@mail/db";
import { user } from "@mail/db/schema/auth";
import { mailbox } from "@mail/db/schema/mail";
import { eq } from "drizzle-orm";

import { findMailbox } from "./mail";

/** Whose picture is being changed: the signed-in account, or one of its addresses. */
export type PictureTarget = { kind: "user" } | { kind: "address"; id: string };

/**
 * Saves a picture URL (or clears it with null) and returns the URL it
 * replaced, so the caller can remove the old file from storage.
 */
export async function setPicture(
	db: Database,
	userId: string,
	target: PictureTarget,
	url: string | null,
): Promise<string | null> {
	if (target.kind === "user") {
		const [row] = await db
			.select({ image: user.image })
			.from(user)
			.where(eq(user.id, userId))
			.limit(1);
		await db.update(user).set({ image: url }).where(eq(user.id, userId));
		return row?.image ?? null;
	}
	// Throws NOT_FOUND unless the address is in a workspace the user belongs to.
	const row = await findMailbox(db, userId, target.id);
	await db.update(mailbox).set({ image: url }).where(eq(mailbox.id, row.id));
	return row.image;
}

import { sql } from "drizzle-orm";
import {
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { user } from "./auth";
import { workspace } from "./workspace";

/**
 * A mail address in a workspace. Each one is an account on the mail server;
 * the app keeps its generated password (encrypted) to open sessions for it.
 */
export const mailbox = sqliteTable(
	"mailbox",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** Null only for rows created before workspaces existed; backfilled at startup. */
		workspaceId: text("workspace_id").references(() => workspace.id, {
			onDelete: "cascade",
		}),
		email: text("email").notNull(),
		displayName: text("display_name").notNull(),
		/** Public URL of the address's picture, when one was uploaded. */
		image: text("image"),
		/** Account id on the mail server. */
		accountId: text("account_id").notNull(),
		/** Encrypted mail server password. */
		secret: text("secret").notNull(),
		sortOrder: integer("sort_order").default(0).notNull(),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
	},
	(table) => [
		index("mailbox_userId_idx").on(table.userId),
		uniqueIndex("mailbox_email_idx").on(table.email),
	],
);

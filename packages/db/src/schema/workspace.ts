import { sql } from "drizzle-orm";
import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { user } from "./auth";

const createdAt = () =>
	integer("created_at", { mode: "timestamp_ms" })
		.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
		.notNull();

/**
 * A customer. Everything a customer owns (domains, addresses) hangs off a
 * workspace, and every query is scoped to the caller's workspace.
 */
export const workspace = sqliteTable("workspace", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	/** Decides the limits that apply; see `PLANS` in the API package. */
	plan: text("plan").default("beta").notNull(),
	/** A suspended workspace can read its mail but not send or add anything. */
	status: text("status", { enum: ["active", "suspended"] })
		.default("active")
		.notNull(),
	/** When the owner finished (or skipped) guided setup. Null sends them to it. */
	onboardedAt: integer("onboarded_at", { mode: "timestamp_ms" }),
	createdAt: createdAt(),
});

export const workspaceMember = sqliteTable(
	"workspace_member",
	{
		workspaceId: text("workspace_id")
			.notNull()
			.references(() => workspace.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		role: text("role", { enum: ["owner", "admin", "member"] }).notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		primaryKey({ columns: [table.workspaceId, table.userId] }),
		index("workspace_member_userId_idx").on(table.userId),
	],
);

/**
 * A mail domain claimed by a workspace. It only becomes active on the mail
 * server once the workspace proves it controls the domain's DNS. Any number
 * of workspaces may claim a name, each with its own token; the first to prove
 * it gets it, and then no other workspace can activate it.
 */
export const domain = sqliteTable(
	"domain",
	{
		id: text("id").primaryKey(),
		workspaceId: text("workspace_id")
			.notNull()
			.references(() => workspace.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		/** Value the owner publishes in DNS to prove control of the domain. */
		verifyToken: text("verify_token").notNull(),
		verifiedAt: integer("verified_at", { mode: "timestamp_ms" }),
		/** Domain id on the mail server; set when the domain is activated. */
		serverId: text("server_id"),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("domain_workspace_name_idx").on(table.workspaceId, table.name),
		uniqueIndex("domain_active_name_idx")
			.on(table.name)
			.where(sql`${table.serverId} is not null`),
		index("domain_workspaceId_idx").on(table.workspaceId),
	],
);

/** An invite from the operator. Sign-up is open; an invite link only fills in the email. */
export const invite = sqliteTable(
	"invite",
	{
		id: text("id").primaryKey(),
		token: text("token").notNull(),
		email: text("email").notNull(),
		note: text("note"),
		createdBy: text("created_by").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: createdAt(),
		usedAt: integer("used_at", { mode: "timestamp_ms" }),
	},
	(table) => [
		uniqueIndex("invite_token_idx").on(table.token),
		index("invite_email_idx").on(table.email),
	],
);

/** People who asked for access from the landing page. */
export const waitlist = sqliteTable(
	"waitlist",
	{
		id: text("id").primaryKey(),
		email: text("email").notNull(),
		name: text("name"),
		domain: text("domain"),
		createdAt: createdAt(),
		invitedAt: integer("invited_at", { mode: "timestamp_ms" }),
	},
	(table) => [uniqueIndex("waitlist_email_idx").on(table.email)],
);

/** Operators of the service itself, who can issue invites. */
export const platformAdmin = sqliteTable("platform_admin", {
	userId: text("user_id")
		.primaryKey()
		.references(() => user.id, { onDelete: "cascade" }),
	createdAt: createdAt(),
});

/**
 * One row per message sent, with how many people it went to. Sending limits
 * are counted from this, and it shows the operator who is sending how much.
 */
export const sendEvent = sqliteTable(
	"send_event",
	{
		id: text("id").primaryKey(),
		workspaceId: text("workspace_id")
			.notNull()
			.references(() => workspace.id, { onDelete: "cascade" }),
		mailboxId: text("mailbox_id").notNull(),
		recipients: integer("recipients").notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		index("send_event_workspace_idx").on(table.workspaceId, table.createdAt),
		index("send_event_mailbox_idx").on(table.mailboxId, table.createdAt),
	],
);

import path from "node:path";

import { ensureWorkspaces } from "@mail/api/bootstrap";
import { runMigrations } from "@mail/db/migrate";

import { mailConfig } from "./context";
import { db } from "./services";

/**
 * In production the database schema is brought up to date at startup, so a
 * deploy never needs a separate migration step. Development uses
 * `bun run db:push` instead.
 */
if (process.env.NODE_ENV === "production") {
	const folder =
		process.env.MIGRATIONS_DIR ??
		path.join(process.cwd(), "../../packages/db/src/migrations");
	await runMigrations(db, folder);
}

// Moves data from before workspaces existed into one. A no-op afterwards.
try {
	await ensureWorkspaces(db, mailConfig);
} catch (error) {
	console.error(
		"Could not bring existing data into a workspace; will retry on next start.",
		error,
	);
}

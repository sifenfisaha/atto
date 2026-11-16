import path from "node:path";

import { runMigrations } from "@mail/db/migrate";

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

import { migrate } from "drizzle-orm/libsql/migrator";

import type { Database } from "./index";

/** Applies any SQL migrations that have not run against this database yet. */
export async function runMigrations(db: Database, migrationsFolder: string) {
	await migrate(db, { migrationsFolder });
}

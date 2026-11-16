import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@mail/db";
import * as schema from "@mail/db/schema/auth";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { count } from "drizzle-orm";

export type AuthConfig = {
	BETTER_AUTH_URL: string;
	BETTER_AUTH_SECRET: string;
};

export function createAuth(env: AuthConfig, database: Database) {
	return betterAuth({
		database: drizzleAdapter(database, {
			provider: "sqlite",
			schema,
		}),
		trustedOrigins: [env.BETTER_AUTH_URL],
		emailAndPassword: { enabled: true, minPasswordLength: 10 },
		databaseHooks: {
			user: {
				create: {
					// This is a single-owner install: only the first account can register.
					before: async () => {
						const [row] = await database
							.select({ value: count() })
							.from(schema.user);
						if ((row?.value ?? 0) > 0) {
							throw new APIError("FORBIDDEN", {
								message:
									"This mail server already has an owner. Sign in instead.",
							});
						}
					},
				},
			},
		},
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		plugins: [nextCookies()],
	});
}

export type Session = ReturnType<typeof createAuth>["$Infer"]["Session"];

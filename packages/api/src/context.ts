import type { Session } from "@mail/auth";
import type { Database } from "@mail/db";

export type MailConfig = {
	/** Base URL of the Stalwart HTTP listener. */
	url: string;
	adminUser: string;
	adminPassword: string;
	/** Key material used to encrypt stored mailbox passwords. */
	secretKey: string;
};

export type Context = {
	session: Session | null;
	db: Database;
	mail: MailConfig;
};

/** The environment values the mail configuration is built from. */
export type MailEnv = {
	STALWART_URL: string;
	STALWART_ADMIN_USER: string;
	STALWART_ADMIN_PASSWORD: string;
	BETTER_AUTH_SECRET: string;
};

/**
 * Builds the mail configuration from the environment object.
 *
 * Takes the whole object on purpose: the env loader replaces direct references
 * to non-secret values (`ENV.STALWART_URL`) with whatever they were at build
 * time, which would ship a workstation's settings to production. Reading them
 * off a parameter keeps them resolved when the server starts.
 */
export function createMailConfig(env: MailEnv): MailConfig {
	return {
		url: env.STALWART_URL,
		adminUser: env.STALWART_ADMIN_USER,
		adminPassword: env.STALWART_ADMIN_PASSWORD,
		secretKey: env.BETTER_AUTH_SECRET,
	};
}

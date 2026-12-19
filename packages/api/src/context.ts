import type { Session } from "@mail/auth";
import type { Database } from "@mail/db";

import {
	createDomainConnectConfig,
	type DomainConnectConfig,
	type DomainConnectEnv,
} from "./domain-connect";
import { createSesConfig, type SesConfig, type SesEnv } from "./ses";

export type MailConfig = {
	/** Base URL of the Stalwart HTTP listener. */
	url: string;
	adminUser: string;
	adminPassword: string;
	/** Key material used to encrypt stored mailbox passwords. */
	secretKey: string;
	/** Public URL of the web app, for links in emails the service sends. */
	appUrl: string;
	/** Amazon SES, which sends mail to other providers. Null when not configured. */
	ses: SesConfig | null;
	/** Signs Domain Connect links. Null when not configured. */
	domainConnect: DomainConnectConfig | null;
	/** Cloudflare's API base URL, without the trailing slash. */
	cloudflareApi: string;
};

export type Context = {
	session: Session | null;
	db: Database;
	mail: MailConfig;
};

/** The environment values the mail configuration is built from. */
export type MailEnv = SesEnv &
	DomainConnectEnv & {
		STALWART_URL: string;
		STALWART_ADMIN_USER: string;
		STALWART_ADMIN_PASSWORD: string;
		BETTER_AUTH_SECRET: string;
		BETTER_AUTH_URL: string;
		/** Cloudflare's API; only tests and development set it. */
		CLOUDFLARE_API_URL?: string;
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
		appUrl: env.BETTER_AUTH_URL.replace(/\/+$/, ""),
		ses: createSesConfig(env),
		domainConnect: createDomainConnectConfig(env),
		cloudflareApi: (
			env.CLOUDFLARE_API_URL || "https://api.cloudflare.com/client/v4"
		).replace(/\/+$/, ""),
	};
}

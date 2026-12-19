import { setTimeout as sleep } from "node:timers/promises";

import type { DnsRecord } from "@mail/jmap/admin";
import { AwsClient } from "aws4fetch";
import { z } from "zod";

/**
 * Amazon SES delivers mail to other providers, and refuses any message whose
 * sender domain is not a verified identity. Every domain on the service is
 * registered with it here. Optional: without it, nothing is registered and
 * sending is not checked.
 *
 * An identity is deleted only to restart a DKIM check that SES has given up
 * on, and is created again at once. Another project shares the AWS account;
 * the IAM policy denies changes to its identities.
 */
export type SesConfig = {
	region: string;
	accessKeyId: string;
	secretAccessKey: string;
};

export type SesEnv = {
	AWS_SES_REGION?: string;
	AWS_SES_ACCESS_KEY_ID?: string;
	AWS_SES_SECRET_ACCESS_KEY?: string;
};

/** Reads the SES settings off the environment object, like `createStorageConfig`. */
export function createSesConfig(env: SesEnv): SesConfig | null {
	const { AWS_SES_REGION, AWS_SES_ACCESS_KEY_ID, AWS_SES_SECRET_ACCESS_KEY } =
		env;
	if (!AWS_SES_REGION || !AWS_SES_ACCESS_KEY_ID || !AWS_SES_SECRET_ACCESS_KEY) {
		return null;
	}
	return {
		region: AWS_SES_REGION,
		accessKeyId: AWS_SES_ACCESS_KEY_ID,
		secretAccessKey: AWS_SES_SECRET_ACCESS_KEY,
	};
}

export type SendingDomain = {
	/** SES has found the DKIM records and accepts mail from the domain. */
	ready: boolean;
	records: DnsRecord[];
};

class SesError extends Error {
	readonly status: number;
	readonly type: string;

	constructor(status: number, type: string, message: string) {
		super(`Amazon SES answered ${status}${type ? ` ${type}` : ""}: ${message}`);
		this.name = "SesError";
		this.status = status;
		this.type = type;
	}
}

/**
 * Every SES call except sending shares one request per second across the AWS
 * account, so a throttled call waits and tries again, as the AWS SDKs do.
 */
const THROTTLE_RETRIES = 3;

async function request(
	ses: SesConfig,
	method: "GET" | "POST" | "PUT" | "DELETE",
	path: string,
	body?: unknown,
): Promise<unknown> {
	const client = new AwsClient({
		accessKeyId: ses.accessKeyId,
		secretAccessKey: ses.secretAccessKey,
		service: "ses",
		region: ses.region,
	});
	const url = `https://email.${ses.region}.amazonaws.com/v2/email/identities${path}`;
	const json = body === undefined ? undefined : JSON.stringify(body);
	for (let attempt = 0; ; attempt++) {
		// Sign, then send the body as a string, as `putObject` does.
		const signed = await client.sign(url, {
			method,
			headers: json ? { "content-type": "application/json" } : {},
			body: json,
		});
		const response = await fetch(signed.url, {
			method,
			headers: signed.headers,
			body: json,
			cache: "no-store",
		});
		if (response.ok) {
			const text = await response.text();
			return text ? JSON.parse(text) : null;
		}
		if (response.status === 429 && attempt < THROTTLE_RETRIES) {
			await sleep(1000 * 2 ** attempt * (0.5 + Math.random()));
			continue;
		}
		const error = (await response.json().catch(() => ({}))) as {
			message?: string;
		};
		throw new SesError(
			response.status,
			response.headers.get("x-amzn-errortype")?.split(":")[0] ?? "",
			error.message ?? response.statusText,
		);
	}
}

const Identity = z.object({
	VerifiedForSendingStatus: z.boolean().nullish(),
	DkimAttributes: z
		.object({
			Tokens: z.array(z.string()).nullish(),
			SigningHostedZone: z.string().nullish(),
			Status: z.string().nullish(),
		})
		.nullish(),
	MailFromAttributes: z
		.object({
			MailFromDomain: z.string().nullish(),
			MailFromDomainStatus: z.string().nullish(),
		})
		.nullish(),
});
type Identity = z.infer<typeof Identity>;

const identityPath = (name: string) => `/${encodeURIComponent(name)}`;

async function getIdentity(
	ses: SesConfig,
	name: string,
): Promise<Identity | null> {
	try {
		return Identity.parse(await request(ses, "GET", identityPath(name)));
	} catch (error) {
		if (error instanceof SesError && error.status === 404) return null;
		throw error;
	}
}

async function createIdentity(ses: SesConfig, name: string): Promise<Identity> {
	try {
		return Identity.parse(
			await request(ses, "POST", "", {
				EmailIdentity: name,
				DkimSigningAttributes: { NextSigningKeyLength: "RSA_2048_BIT" },
			}),
		);
	} catch (error) {
		// Another request created it since the lookup.
		if (error instanceof SesError && error.type === "AlreadyExistsException") {
			const identity = await getIdentity(ses, name);
			if (identity) return identity;
		}
		throw error;
	}
}

function recordsOf(
	ses: SesConfig,
	name: string,
	identity: Identity,
): DnsRecord[] {
	const zone =
		identity.DkimAttributes?.SigningHostedZone ?? "dkim.amazonses.com";
	const bounce = `bounce.${name}`;
	return [
		...(identity.DkimAttributes?.Tokens ?? []).map(
			(token): DnsRecord => ({
				name: `${token}._domainkey.${name}`,
				host: `${token}._domainkey`,
				type: "CNAME",
				value: `${token}.${zone}`,
				priority: null,
				purpose: "DKIM signature (Amazon SES)",
				required: true,
			}),
		),
		{
			name: bounce,
			host: "bounce",
			type: "MX",
			value: `feedback-smtp.${ses.region}.amazonses.com`,
			priority: 10,
			purpose: "Bounces (Amazon SES)",
			required: false,
		},
		{
			name: bounce,
			host: "bounce",
			type: "TXT",
			value: "v=spf1 include:amazonses.com -all",
			priority: null,
			purpose: "Bounces (Amazon SES)",
			required: false,
		},
	];
}

const READY_TTL = 60 * 60_000;
// SES looks at DNS on its own schedule, minutes apart, while every guided-setup
// screen polls. Asking about a waiting domain at most this often keeps the SES
// account, which another project shares, well under its request limits.
const PENDING_TTL = 30_000;
const known = new Map<string, { domain: SendingDomain; at: number }>();

/**
 * Registers the domain with SES if it is not yet, points its bounces at
 * `bounce.<domain>`, and returns whether SES accepts mail from it along with
 * the DNS records it needs. Safe to call any number of times.
 */
export async function sendingDomain(
	ses: SesConfig,
	name: string,
): Promise<SendingDomain> {
	const cached = known.get(name);
	const ttl = cached?.domain.ready ? READY_TTL : PENDING_TTL;
	if (cached && Date.now() - cached.at < ttl) return cached.domain;

	let identity =
		(await getIdentity(ses, name)) ?? (await createIdentity(ses, name));
	// SES looks for the DKIM records for 72 hours, then marks the identity
	// FAILED and never looks again. Creating it again restarts the check. The
	// DKIM tokens stay the same (seen on 2026-12-19), so the records do too.
	if (identity.DkimAttributes?.Status === "FAILED") {
		await request(ses, "DELETE", identityPath(name));
		identity = await createIdentity(ses, name);
	}
	const mailFrom = `bounce.${name}`;
	const from = identity.MailFromAttributes;
	// A FAILED bounce domain is likewise only checked again once it is set again.
	if (
		from?.MailFromDomain !== mailFrom ||
		from?.MailFromDomainStatus === "FAILED"
	) {
		// Until the bounce records are published, SES uses its own bounce domain.
		await request(ses, "PUT", `${identityPath(name)}/mail-from`, {
			MailFromDomain: mailFrom,
			BehaviorOnMxFailure: "USE_DEFAULT_VALUE",
		});
	}
	const domain = {
		ready: identity.VerifiedForSendingStatus === true,
		records: recordsOf(ses, name, identity),
	};
	known.set(name, { domain, at: Date.now() });
	return domain;
}

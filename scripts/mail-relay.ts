/**
 * Sends mail for other providers through Amazon SES (SMTP on port 587)
 * instead of delivering it directly on port 25.
 *
 *   bun scripts/mail-relay.ts status     show how outgoing mail is routed, and
 *                                        whether SES accepts each domain
 *   bun scripts/mail-relay.ts on         send external mail through SES
 *   bun scripts/mail-relay.ts off        deliver directly again (port 25)
 *
 * Add --local to act on the development server instead of production.
 *
 * The SMTP login (IAM user atto-smtp) is read from .relay.env (not committed):
 *
 *   SMTP_RELAY_HOST=email-smtp.eu-north-1.amazonaws.com
 *   SMTP_RELAY_PORT=587
 *   SMTP_RELAY_USER=<access key ID>
 *   SMTP_RELAY_PASSWORD=<SMTP password derived from the secret access key>
 *
 * SES refuses mail from a domain it has not verified. Before switching, `on`
 * checks every domain on the mail server with SES, using AWS_SES_* from
 * .env.production (apps/web/.env with --local). It refuses while any domain is
 * not ready and lists the DNS records each one is missing. --force switches
 * anyway. Like the Domains page, `status` and `on` register a domain that SES
 * does not know yet.
 *
 * Mail between local addresses never uses the relay. Receiving is unaffected.
 */
import { checkRecords } from "../packages/api/src/dns";
import { createSesConfig, sendingDomain } from "../packages/api/src/ses";
import type { DnsRecord } from "../packages/jmap/src/admin";

const action = process.argv[2];
const local = process.argv.includes("--local");
const force = process.argv.includes("--force");
if (!["status", "on", "off"].includes(action ?? "")) {
	console.error(
		"Usage: bun scripts/mail-relay.ts status|on|off [--local] [--force]",
	);
	process.exit(2);
}

const root = new URL("..", import.meta.url).pathname;
const HOST = process.env.VPS_HOST ?? "deploy@91.98.173.178";
const ROUTE = "relay";
const TUNNEL_PORT = 8582;

async function readEnvFile(path: string) {
	const file = Bun.file(path);
	const values: Record<string, string> = {};
	if (await file.exists()) {
		for (const line of (await file.text()).split("\n")) {
			const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
			if (match?.[1]) values[match[1]] = match[2] ?? "";
		}
	}
	return values;
}

const serverEnvFile = local ? "apps/web/.env" : ".env.production";
const serverEnv = await readEnvFile(`${root}${serverEnvFile}`);
const base = local
	? "http://127.0.0.1:8580"
	: `http://127.0.0.1:${TUNNEL_PORT}`;
const authorization = `Basic ${Buffer.from(
	`${serverEnv.STALWART_ADMIN_USER}:${serverEnv.STALWART_ADMIN_PASSWORD}`,
).toString("base64")}`;

const tunnel = local
	? null
	: Bun.spawn(
			[
				"ssh",
				"-o",
				"BatchMode=yes",
				"-o",
				"ConnectTimeout=20",
				"-o",
				"ConnectionAttempts=5",
				"-o",
				"ExitOnForwardFailure=yes",
				"-N",
				"-L",
				`${TUNNEL_PORT}:127.0.0.1:8580`,
				HOST,
			],
			{ stdout: "ignore", stderr: "inherit" },
		);

type Call = [string, Record<string, unknown>];

async function jmap(calls: Call[]) {
	const session = (await (
		await fetch(`${base}/jmap/session`, { headers: { authorization } })
	).json()) as { primaryAccounts: Record<string, string> };
	const accountId = session.primaryAccounts["urn:stalwart:jmap"];
	const response = await fetch(`${base}/jmap/`, {
		method: "POST",
		headers: { authorization, "content-type": "application/json" },
		body: JSON.stringify({
			using: ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"],
			methodCalls: calls.map(([name, args], index) => [
				name,
				{ accountId, ...args },
				String(index),
			]),
		}),
	});
	const body = (await response.json()) as {
		methodResponses: [string, Record<string, any>, string][];
	};
	for (const [name, args] of body.methodResponses) {
		const failed = args.notCreated ?? args.notUpdated ?? args.notDestroyed;
		if (name === "error" || (failed && Object.keys(failed).length)) {
			throw new Error(
				`Mail server rejected ${name}: ${JSON.stringify(failed ?? args).slice(0, 400)}`,
			);
		}
	}
	return body.methodResponses.map(([, args]) => args);
}

async function waitUntilUp() {
	for (let attempt = 0; attempt < 60; attempt++) {
		try {
			if ((await fetch(`${base}/healthz/live`)).ok) return;
		} catch {
			// Tunnel not ready yet.
		}
		await Bun.sleep(500);
	}
	throw new Error("The mail server did not answer.");
}

type Readiness = { name: string; ready: boolean; missing: DnsRecord[] };

/** Every domain on the mail server, with whether SES accepts its mail. Null without SES settings. */
async function sesReadiness(): Promise<Readiness[] | null> {
	const ses = createSesConfig(serverEnv);
	if (!ses) return null;
	const [domains] = await jmap([
		["x:Domain/get", { ids: null, properties: ["name"] }],
	]);
	const names = ((domains?.list ?? []) as { name: string }[])
		.map((domain) => domain.name)
		.sort();
	const result: Readiness[] = [];
	// One at a time: SES allows one management request per second per account.
	for (const name of names) {
		const sending = await sendingDomain(ses, name);
		const required = sending.ready
			? []
			: sending.records.filter((record) => record.required);
		const checks = await checkRecords(required);
		result.push({
			name,
			ready: sending.ready,
			missing: required.filter(
				(_, index) => checks[index]?.status !== "verified",
			),
		});
	}
	return result;
}

function printReadiness(domains: Readiness[]) {
	for (const domain of domains) {
		if (domain.ready) {
			console.log(`  ${domain.name}: ready`);
		} else if (domain.missing.length === 0) {
			console.log(
				`  ${domain.name}: not ready. Its DKIM records are in DNS, but SES has not found them yet.`,
			);
		} else {
			console.log(
				`  ${domain.name}: not ready. Add these records (in Cloudflare, DNS only):`,
			);
			for (const record of domain.missing) {
				console.log(`    ${record.type} ${record.name} ${record.value}`);
			}
		}
	}
}

const SES_MISSING = `Amazon SES is not configured: ${serverEnvFile} needs AWS_SES_REGION, AWS_SES_ACCESS_KEY_ID and AWS_SES_SECRET_ACCESS_KEY.`;

/**
 * Stalwart DKIM-signs mail when it is submitted, before it picks a route, and
 * signs each message twice (Ed25519 and RSA). SES refuses a message with more
 * than one DKIM-Signature header ("554 Duplicate header"), and signs with the
 * sender's domain itself. So while SES carries the mail, Stalwart does not
 * sign; delivering directly, it signs as it does by default.
 */
const SIGNING = {
	relay: {
		mail: { match: {}, else: "false" },
		reports: { match: {}, else: "false" },
	},
	direct: {
		mail: {
			match: {
				"0": {
					if: "is_local_domain(sender_domain) && !is_empty(authenticated_as)",
					// biome-ignore lint/suspicious/noThenProperty: "then" is a field of the mail server's rule format
					then: "sender_domain",
				},
			},
			else: "false",
		},
		reports: { match: {}, else: "system('report_domain')" },
	},
};

/** Sets DKIM signing and applies the changed settings, which Stalwart only reads on reload. */
async function applySigning(mode: keyof typeof SIGNING) {
	await jmap([
		[
			"x:MtaStageData/set",
			{ update: { singleton: { dkimSignDomain: SIGNING[mode].mail } } },
		],
		[
			"x:DkimReportSettings/set",
			{ update: { singleton: { dkimSignDomain: SIGNING[mode].reports } } },
		],
		["x:Action/set", { create: { reload: { "@type": "ReloadSettings" } } }],
	]);
}

const LOCAL_FIRST = {
	// biome-ignore lint/suspicious/noThenProperty: "then" is a field of the mail server's rule format
	"0": { if: "is_local_domain(rcpt_domain)", then: "'local'" },
};

try {
	await waitUntilUp();
	const [routes, strategy] = await jmap([
		["x:MtaRoute/get", { ids: null }],
		["x:MtaOutboundStrategy/get", { ids: ["singleton"] }],
	]);
	const existing = ((routes?.list ?? []) as Record<string, any>[]).find(
		(route) => route.name === ROUTE,
	);
	const current = String(strategy?.list?.[0]?.route?.else ?? "");

	if (action === "status") {
		console.log(
			current === `'${ROUTE}'`
				? `External mail goes through ${existing?.host}:${existing?.port} (user ${existing?.authUsername}).`
				: "External mail is delivered directly (port 25).",
		);
		if (existing && current !== `'${ROUTE}'`) {
			console.log(
				`A relay is configured (${existing.host}:${existing.port}) but not in use.`,
			);
		}
		const [data] = await jmap([
			[
				"x:MtaStageData/get",
				{ ids: ["singleton"], properties: ["dkimSignDomain"] },
			],
		]);
		const signing = data?.list?.[0]?.dkimSignDomain;
		console.log(
			JSON.stringify(signing) === JSON.stringify(SIGNING.relay.mail)
				? "The mail server does not DKIM-sign (SES signs)."
				: "The mail server DKIM-signs outgoing mail.",
		);
		const domains = await sesReadiness();
		if (domains) {
			console.log("Amazon SES:");
			printReadiness(domains);
		} else {
			console.log(SES_MISSING);
		}
	} else if (action === "on") {
		const relay = await readEnvFile(`${root}.relay.env`);
		const missing = ["SMTP_RELAY_USER", "SMTP_RELAY_PASSWORD"].filter(
			(key) => !relay[key],
		);
		if (missing.length) {
			throw new Error(
				`.relay.env is missing ${missing.join(" and ")}. See the top of this script.`,
			);
		}
		const domains = await sesReadiness();
		const waiting = domains?.filter((domain) => !domain.ready) ?? [];
		if (!force && (!domains || waiting.length)) {
			if (domains) {
				console.error(
					"Amazon SES would refuse mail to other providers from these domains:",
				);
				printReadiness(waiting);
			} else {
				console.error(SES_MISSING);
			}
			console.error("Relay not switched. Pass --force to switch anyway.");
			process.exitCode = 1;
		} else {
			const route = {
				"@type": "Relay",
				name: ROUTE,
				description: "Amazon SES: mail to other providers",
				host: relay.SMTP_RELAY_HOST || "email-smtp.eu-north-1.amazonaws.com",
				// 587 with STARTTLS.
				port: Number(relay.SMTP_RELAY_PORT || 587),
				protocol: "smtp",
				implicitTls: false,
				allowInvalidCerts: false,
				authUsername: relay.SMTP_RELAY_USER,
				authSecret: { "@type": "Value", secret: relay.SMTP_RELAY_PASSWORD },
			};
			await jmap([
				existing
					? (() => {
							// The name and type of an existing route are read-only.
							const { name: _, "@type": __, ...changes } = route;
							return ["x:MtaRoute/set", { update: { [existing.id]: changes } }];
						})()
					: ["x:MtaRoute/set", { create: { relay: route } }],
			]);
			await jmap([
				[
					"x:MtaOutboundStrategy/set",
					{
						update: {
							singleton: {
								route: { match: LOCAL_FIRST, else: `'${ROUTE}'` },
								// Never fall back to an unverified TLS connection: the relay
								// receives the account password.
								tls: { match: {}, else: "'default'" },
							},
						},
					},
				],
			]);
			await applySigning("relay");
			console.log(
				`Relay on: external mail now goes through ${route.host}:${route.port}.`,
			);
		}
	} else {
		await jmap([
			[
				"x:MtaOutboundStrategy/set",
				{
					update: {
						singleton: {
							route: { match: LOCAL_FIRST, else: "'mx'" },
							tls: {
								match: {
									"0": {
										if: "retry_num > 0 && last_error == 'tls'",
										// biome-ignore lint/suspicious/noThenProperty: "then" is a field of the mail server's rule format
										then: "'invalid-tls'",
									},
								},
								else: "'default'",
							},
						},
					},
				},
			],
		]);
		if (existing) await jmap([["x:MtaRoute/set", { destroy: [existing.id] }]]);
		await applySigning("direct");
		console.log("Relay off: external mail is delivered directly (port 25).");
	}
} finally {
	tunnel?.kill();
}

/**
 * Sends outgoing mail through a relay (smarthost) instead of delivering it
 * directly, for hosts whose provider blocks outbound port 25.
 *
 *   bun scripts/mail-relay.ts status     show how outgoing mail is routed
 *   bun scripts/mail-relay.ts on         route external mail through the relay
 *   bun scripts/mail-relay.ts off        deliver directly again (port 25)
 *
 * Add --local to act on the development server instead of production.
 *
 * The relay account is read from .relay.env (not committed):
 *
 *   SMTP_RELAY_HOST=mail.smtp2go.com
 *   SMTP_RELAY_PORT=587
 *   SMTP_RELAY_USER=...
 *   SMTP_RELAY_PASSWORD=...
 *
 * Mail between local addresses never uses the relay. Receiving is unaffected.
 * Before turning it on, verify the domain with the relay provider (they give
 * DNS records to add), or receivers will distrust the mail; see DEPLOYMENT.md.
 */
const action = process.argv[2];
const local = process.argv.includes("--local");
if (!["status", "on", "off"].includes(action ?? "")) {
	console.error("Usage: bun scripts/mail-relay.ts status|on|off [--local]");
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

const serverEnv = await readEnvFile(
	local ? `${root}apps/web/.env` : `${root}.env.production`,
);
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
				? `External mail goes through the relay ${existing?.host}:${existing?.port} (user ${existing?.authUsername}).`
				: "External mail is delivered directly (port 25).",
		);
		if (existing && current !== `'${ROUTE}'`) {
			console.log(
				`A relay is configured (${existing.host}:${existing.port}) but not in use.`,
			);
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
		const route = {
			"@type": "Relay",
			name: ROUTE,
			description:
				"Outgoing mail relay (used while direct delivery on port 25 is blocked)",
			host: relay.SMTP_RELAY_HOST || "mail.smtp2go.com",
			// 587 with STARTTLS. Hetzner blocks 25 and 465 outbound.
			port: Number(relay.SMTP_RELAY_PORT || 587),
			protocol: "smtp",
			implicitTls: false,
			allowInvalidCerts: false,
			authUsername: relay.SMTP_RELAY_USER,
			authSecret: { "@type": "Value", secret: relay.SMTP_RELAY_PASSWORD },
		};
		await jmap([
			existing
				? ["x:MtaRoute/set", { update: { [existing.id]: route } }]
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
		console.log(
			`Relay on: external mail now goes through ${route.host}:${route.port}.`,
		);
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
		console.log("Relay off: external mail is delivered directly (port 25).");
	}
} finally {
	tunnel?.kill();
}

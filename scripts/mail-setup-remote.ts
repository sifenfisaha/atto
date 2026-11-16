/**
 * First-time setup of the production mail server, run from a workstation.
 *
 *   bun scripts/mail-setup-remote.ts
 *
 * Reaches Stalwart's loopback-only HTTP port through an SSH tunnel, completes
 * its setup for the domain, and records the generated administrator account in
 * two places: the local .env.production (pushed to the web app by the deploy
 * scripts) and /opt/seefun-mail-server/admin.env on the host (used by the
 * certificate sync job). Secrets never appear on a command line or in output.
 *
 * Safe to re-run: it does nothing once the saved credentials work.
 */
import { randomBytes } from "node:crypto";

import { $ } from "bun";

const HOST = process.env.VPS_HOST ?? "deploy@91.98.173.178";
const DOMAIN = process.env.MAIL_DOMAIN ?? "seefun.dev";
/** Name of the mail server itself: MX target, SMTP/IMAP host, reverse DNS. */
const MAIL_HOSTNAME = process.env.MAIL_HOSTNAME ?? `mx.${DOMAIN}`;
/** Public URL of the web app. */
const APP_URL = process.env.APP_URL ?? `https://mail.${DOMAIN}`;
const APP = "seefun-mail";
const PORT = "3160";
const CONTAINER = "seefun-mail-server";
const SERVER_DIR = "/opt/seefun-mail-server";
const TUNNEL_PORT = 8581;

// One shared connection for every ssh call: fewer handshakes, and a dropped
// connection attempt is retried instead of failing the run.
const SSH = [
	"ssh",
	"-o",
	"BatchMode=yes",
	"-o",
	"ConnectTimeout=20",
	"-o",
	"ConnectionAttempts=5",
	"-o",
	"ControlMaster=auto",
	"-o",
	`ControlPath=${process.env.HOME}/.ssh/cm-%r@%h-%p`,
	"-o",
	"ControlPersist=15m",
];

const root = new URL("..", import.meta.url).pathname;
const envFile = `${root}.env.production`;
const base = `http://127.0.0.1:${TUNNEL_PORT}`;

const basic = (user: string, password: string) =>
	`Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;

async function readEnv() {
	const file = Bun.file(envFile);
	const values = new Map<string, string>();
	if (await file.exists()) {
		for (const line of (await file.text()).split("\n")) {
			const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
			if (match?.[1]) values.set(match[1], match[2] ?? "");
		}
	}
	return values;
}

async function writeEnv(values: Map<string, string>) {
	const body = [...values].map(([key, value]) => `${key}=${value}`).join("\n");
	await Bun.write(envFile, `${body}\n`);
	await $`chmod 600 ${envFile}`;
}

async function waitUntilUp() {
	for (let attempt = 0; attempt < 90; attempt++) {
		try {
			if ((await fetch(`${base}/healthz/live`)).ok) return;
		} catch {
			// Tunnel or server not ready yet.
		}
		await Bun.sleep(1000);
	}
	throw new Error(
		"The mail server did not answer through the tunnel within 90 seconds.",
	);
}

async function session(user: string, password: string) {
	const response = await fetch(`${base}/jmap/session`, {
		headers: { authorization: basic(user, password) },
	});
	return response.ok
		? ((await response.json()) as { primaryAccounts: Record<string, string> })
		: null;
}

/**
 * Settings applied on every run, so a rebuilt server ends up configured the
 * same way as the live one.
 */
async function applySettings(user: string, password: string) {
	const headers = {
		authorization: basic(user, password),
		"content-type": "application/json",
	};
	const accountId = (await session(user, password))?.primaryAccounts[
		"urn:stalwart:jmap"
	];
	const call = async (name: string, args: Record<string, unknown>) => {
		const response = await fetch(`${base}/jmap/`, {
			method: "POST",
			headers,
			body: JSON.stringify({
				using: ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"],
				methodCalls: [[name, { accountId, ...args }, "0"]],
			}),
		});
		const result = (
			(await response.json()) as { methodResponses: [string, any, string][] }
		).methodResponses[0];
		if (!result || result[0] === "error" || result[1].notUpdated) {
			throw new Error(
				`Mail server rejected ${name}: ${JSON.stringify(result).slice(0, 300)}`,
			);
		}
		return result[1];
	};

	// The container has no IPv6 route, so trying IPv6 first only delays every
	// delivery until it falls back. Deliver over IPv4 only.
	const routes = (await call("x:MtaRoute/get", { ids: null })).list as Record<
		string,
		any
	>[];
	const mx = routes.find((route) => route["@type"] === "Mx");
	if (mx && mx.ipLookupStrategy !== "v4Only") {
		await call("x:MtaRoute/set", {
			update: { [mx.id]: { ipLookupStrategy: "v4Only" } },
		});
		console.log("Outgoing mail now uses IPv4 only.");
	}
}

/** Stores the admin account on the host for the certificate sync job. */
async function saveAdminOnHost(user: string, password: string) {
	const content = `STALWART_ADMIN_USER=${user}\nSTALWART_ADMIN_PASSWORD=${password}\n`;
	// Sent over stdin so the secret is never part of a command line.
	await $`${SSH} ${HOST} ${`sudo sh -c 'umask 077; cat > ${SERVER_DIR}/admin.env'`} < ${new Response(content)}`.quiet();
}

const tunnel = Bun.spawn(
	[
		...SSH,
		"-N",
		"-o",
		"ExitOnForwardFailure=yes",
		"-L",
		`${TUNNEL_PORT}:127.0.0.1:8580`,
		HOST,
	],
	{ stdout: "ignore", stderr: "inherit" },
);

try {
	await waitUntilUp();
	const env = await readEnv();

	// Values the web app needs regardless of the mail server's state.
	if (!env.get("BETTER_AUTH_SECRET")) {
		env.set("BETTER_AUTH_SECRET", randomBytes(48).toString("base64url"));
	}
	env.set("NODE_ENV", "production");
	env.set("PORT", PORT);
	env.set("HOSTNAME", "127.0.0.1");
	env.set("BETTER_AUTH_URL", APP_URL);
	env.set("DATABASE_URL", `file:/var/lib/${APP}/mail.db`);
	env.set("STALWART_URL", "http://127.0.0.1:8580");

	const savedUser = env.get("STALWART_ADMIN_USER");
	const savedPassword = env.get("STALWART_ADMIN_PASSWORD");
	if (savedUser && savedPassword && (await session(savedUser, savedPassword))) {
		await writeEnv(env);
		await saveAdminOnHost(savedUser, savedPassword);
		await applySettings(savedUser, savedPassword);
		console.log(`Mail server is already set up (admin: ${savedUser}).`);
	} else {
		// A fresh Stalwart prints a one-time setup password in its log.
		const logs =
			await $`${SSH} ${HOST} ${`sudo docker logs ${CONTAINER} 2>&1`}`.quiet();
		const password = logs.stdout.toString().match(/password:\s+(\S+)/)?.[1];
		const setup = password ? await session("admin", password) : null;
		if (!password || !setup) {
			throw new Error(
				`The mail server is already set up, but ${envFile} does not hold working admin credentials.`,
			);
		}

		const response = await fetch(`${base}/jmap/`, {
			method: "POST",
			headers: {
				authorization: basic("admin", password),
				"content-type": "application/json",
			},
			body: JSON.stringify({
				using: ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"],
				methodCalls: [
					[
						"x:Bootstrap/set",
						{
							accountId: setup.primaryAccounts["urn:stalwart:jmap"],
							update: {
								singleton: {
									defaultHostname: MAIL_HOSTNAME,
									defaultDomain: DOMAIN,
									// Caddy owns ports 80/443 on this host and issues the
									// certificate; cert-sync.py hands it to Stalwart.
									requestTlsCertificate: false,
									generateDkimKeys: true,
									// Log to the container's output, which Docker rotates.
									tracer: { "@type": "Stdout", level: "info", ansi: false },
								},
							},
						},
						"0",
					],
				],
			}),
		});
		const body = (await response.json()) as {
			methodResponses: [
				string,
				{ updated?: { singleton?: { username: string; secret: string } } },
				string,
			][];
		};
		const admin = body.methodResponses[0]?.[1].updated?.singleton;
		if (!admin) {
			throw new Error(
				`Setup was rejected: ${JSON.stringify(body).slice(0, 500)}`,
			);
		}

		env.set("STALWART_ADMIN_USER", admin.username);
		env.set("STALWART_ADMIN_PASSWORD", admin.secret);
		await writeEnv(env);
		await saveAdminOnHost(admin.username, admin.secret);

		// Setup takes effect after a restart.
		await $`${SSH} ${HOST} ${`sudo docker restart ${CONTAINER}`}`.quiet();
		await Bun.sleep(2000);
		await waitUntilUp();
		if (!(await session(admin.username, admin.secret))) {
			throw new Error(
				"Setup finished but the new administrator cannot sign in.",
			);
		}
		await applySettings(admin.username, admin.secret);
		console.log(
			`Mail server set up for ${DOMAIN} as ${MAIL_HOSTNAME} (admin: ${admin.username}).`,
		);
	}
	console.log(`Production settings are in ${envFile} (not committed).`);
} finally {
	tunnel.kill();
}

/**
 * Starts the local Stalwart mail server and, on first run, completes its
 * setup so the app can talk to it.
 *
 *   bun run mail:dev [domain]     (default domain: seefun.test)
 *
 * Use a domain that does not exist on the internet (".test") for development,
 * so nothing sent from your machine can reach real mailboxes.
 */
import { $ } from "bun";

const root = new URL("..", import.meta.url).pathname;
const envFile = `${root}apps/web/.env`;
const base = "http://127.0.0.1:8580";
const container = "mail-stalwart-dev";
const domain = process.argv[2] ?? "seefun.test";

const basic = (user: string, password: string) =>
	`Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;

async function waitUntilUp() {
	for (let attempt = 0; attempt < 90; attempt++) {
		try {
			if ((await fetch(`${base}/healthz/live`)).ok) return;
		} catch {
			// Not listening yet.
		}
		await Bun.sleep(1000);
	}
	throw new Error(
		"Stalwart did not start within 90 seconds. Check: docker logs mail-stalwart-dev",
	);
}

async function canSignIn(user: string, password: string) {
	const response = await fetch(`${base}/jmap/session`, {
		headers: { authorization: basic(user, password) },
	});
	return response.ok
		? ((await response.json()) as { primaryAccounts: Record<string, string> })
		: null;
}

async function readEnv() {
	const file = Bun.file(envFile);
	const text = (await file.exists()) ? await file.text() : "";
	const values = new Map<string, string>();
	for (const line of text.split("\n")) {
		const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
		if (match?.[1]) values.set(match[1], match[2] ?? "");
	}
	return { text, values };
}

async function writeEnv(updates: Record<string, string>) {
	let { text } = await readEnv();
	for (const [key, value] of Object.entries(updates)) {
		const line = `${key}=${value}`;
		const pattern = new RegExp(`^${key}=.*$`, "m");
		text = pattern.test(text)
			? text.replace(pattern, line)
			: `${text.trimEnd()}\n${line}\n`;
	}
	await Bun.write(envFile, text);
}

await $`docker compose -f ${root}docker-compose.dev.yml up -d`.quiet();
await waitUntilUp();

const { values } = await readEnv();
const savedUser = values.get("STALWART_ADMIN_USER");
const savedPassword = values.get("STALWART_ADMIN_PASSWORD");
if (savedUser && savedPassword && (await canSignIn(savedUser, savedPassword))) {
	console.log(`Mail server is running at ${base} (admin: ${savedUser}).`);
	process.exit(0);
}

// First run: Stalwart prints a one-time setup password in its log.
const logs = await $`docker logs ${container}`.quiet().nothrow();
const password = `${logs.stdout}${logs.stderr}`.match(/password:\s+(\S+)/)?.[1];
const session = password ? await canSignIn("admin", password) : null;
if (!password || !session) {
	console.error(
		"The mail server is already set up, but apps/web/.env does not hold working admin credentials.\n" +
			"Set STALWART_ADMIN_USER and STALWART_ADMIN_PASSWORD there, or delete .data/stalwart to start over.",
	);
	process.exit(1);
}

const accountId = session.primaryAccounts["urn:stalwart:jmap"];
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
					accountId,
					update: {
						singleton: {
							defaultHostname: `mail.${domain}`,
							defaultDomain: domain,
							// No public DNS in development, so no certificate can be issued.
							requestTlsCertificate: false,
							generateDkimKeys: true,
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
	console.error("Setup was rejected by the mail server:", JSON.stringify(body));
	process.exit(1);
}

await writeEnv({
	STALWART_URL: base,
	STALWART_ADMIN_USER: admin.username,
	STALWART_ADMIN_PASSWORD: admin.secret,
});

// Setup takes effect after a restart.
await $`docker restart ${container}`.quiet();
await waitUntilUp();
console.log(
	`Mail server set up for ${domain}. Admin credentials were written to apps/web/.env.`,
);

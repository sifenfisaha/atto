/**
 * Development only: treats a claimed domain's ownership as proven, without
 * the DNS record, so the steps of guided setup that follow can be tried
 * locally. It does what the Verify button does once it finds the record: the
 * domain is created on the mail server and marked active. Record checks after
 * that still read real DNS.
 *
 *   bun run dev:verify-domain <email> <domain>
 *
 * <email> is the account that claimed the domain. Refuses to run unless the
 * mail server in apps/web/.env is on this machine.
 */
import { createMailConfig, type MailEnv } from "../packages/api/src/context";
import { activateDomain } from "../packages/api/src/routers/domains";
import { createDb } from "../packages/db/src/index";

const [email, name] = process.argv.slice(2).map((arg) => arg.toLowerCase());
if (!email || !name) {
	console.error("Usage: bun run dev:verify-domain <email> <domain>");
	process.exit(2);
}

const webDir = new URL("../apps/web/", import.meta.url);
const env: Record<string, string> = {};
const envText = await Bun.file(new URL(".env", webDir)).text();
for (const line of envText.split("\n")) {
	const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
	if (match?.[1]) env[match[1]] = match[2] ?? "";
}

const mailServer = new URL(env.STALWART_URL ?? "http://unset");
if (!["localhost", "127.0.0.1", "[::1]"].includes(mailServer.hostname)) {
	console.error(
		`Refusing: the mail server is ${mailServer.host}, not this machine. This script is for development only.`,
	);
	process.exit(1);
}

// The app resolves a relative database path from apps/web.
const url = env.DATABASE_URL ?? "";
const db = createDb({
	DATABASE_URL: url.startsWith("file:")
		? `file:${new URL(url.slice("file:".length), webDir).pathname}`
		: url,
});

const owner = await db.query.user.findFirst({ where: { email } });
if (!owner) {
	console.error(`No account for ${email}.`);
	process.exit(1);
}
const memberships = await db.query.workspaceMember.findMany({
	where: { userId: owner.id },
});
const row = await db.query.domain.findFirst({
	where: {
		name,
		workspaceId: { in: memberships.map((member) => member.workspaceId) },
	},
});
if (!row) {
	console.error(`${email} has not claimed ${name}. Add it first.`);
	process.exit(1);
}
if (row.serverId) {
	console.log(`${name} is already active (mail server id ${row.serverId}).`);
	process.exit(0);
}

try {
	await activateDomain(db, createMailConfig(env as MailEnv), row);
} catch (error) {
	// Another workspace already runs the name, or the mail server refused it.
	console.error((error as Error).message);
	process.exit(1);
}
const after = await db.query.domain.findFirst({ where: { id: row.id } });
console.log(
	`${name} is active: mail server id ${after?.serverId}, verified ${after?.verifiedAt?.toISOString()}.`,
);

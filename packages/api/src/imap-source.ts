import { isIP } from "node:net";

import { ImapFlow } from "imapflow";

import type { Source, SourceMessage } from "./mail-import";
import { PrivateNetworkError, resolvePublic } from "./network";

/** The old mailbox as the customer typed it. The password is never stored. */
export type ImapLogin = {
	host: string;
	port: number;
	username: string;
	password: string;
};

export type ImportErrorKind =
	| "wrong-password"
	| "not-found"
	| "private-network"
	| "certificate"
	| "refused"
	| "no-tls"
	| "unsupported"
	| "unreachable";

/** Why the old host could not be opened, in words the customer can act on. */
export class ImportError extends Error {
	readonly kind: ImportErrorKind;
	constructor(kind: ImportErrorKind, message: string) {
		super(message);
		this.name = "ImportError";
		this.kind = kind;
	}
}

const MICROSOFT =
	/(^|\.)(office365\.com|outlook\.com|hotmail\.com|live\.com)$/i;
const GOOGLE = /(^|\.)(gmail\.com|googlemail\.com)$/i;
/** Ports a public host may be reached on: IMAP over TLS, and IMAP with STARTTLS. */
const PORTS = new Set([993, 143]);

/** The first name a certificate is issued for, to suggest in its place. */
function certificateName(error: unknown): string | null {
	const names = (error as { cert?: { subjectaltname?: string } }).cert
		?.subjectaltname;
	const name = names
		?.split(", ")
		.map((entry) => entry.replace(/^DNS:/, ""))
		.find((entry) => entry && !entry.startsWith("*"));
	return name ?? null;
}

function explain(error: unknown, login: ImapLogin): ImportError {
	if (error instanceof ImportError) return error;
	const { host, port } = login;
	const detail = error as {
		code?: string;
		authenticationFailed?: boolean;
		tlsFailed?: boolean;
	};
	if (error instanceof PrivateNetworkError)
		return new ImportError(
			"private-network",
			`${host} points into a private network. Use the old host's public mail server name.`,
		);
	if (detail.authenticationFailed)
		return GOOGLE.test(host)
			? new ImportError(
					"wrong-password",
					"Gmail didn't accept that password. Gmail needs an app password: create one in your Google account under Security, then use it here.",
				)
			: new ImportError(
					"wrong-password",
					`${host} didn't accept that username and password. Check them with your old host and try again.`,
				);
	const code = detail.code ?? "";
	if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ENODATA")
		return new ImportError(
			"not-found",
			`We couldn't find ${host}. Check the server name your old host gave you.`,
		);
	if (code.startsWith("ERR_TLS_CERT") || /CERT|SELF_SIGNED/.test(code)) {
		const name = certificateName(error);
		return new ImportError(
			"certificate",
			name && name.toLowerCase() !== host.toLowerCase()
				? `${host}'s certificate isn't valid for that name. Its certificate is for ${name}: try that as the server.`
				: `${host}'s certificate isn't valid for that name. Use the server name your old host gives for mail apps, often its own server name.`,
		);
	}
	if (detail.tlsFailed)
		return new ImportError(
			"no-tls",
			`${host} doesn't offer a secure connection on port ${port}. Try port 993.`,
		);
	if (code === "ECONNREFUSED")
		return new ImportError(
			"refused",
			`${host} refused the connection on port ${port}. Check the port: it is usually 993.`,
		);
	return new ImportError(
		"unreachable",
		`We couldn't connect to ${host} on port ${port}. Check the server name and port.`,
	);
}

/**
 * Connects and signs in to the old host. Only a public address is used, and
 * always over TLS verified against the name the customer typed. A private
 * address, which only tests and a development server can reach, may use
 * plaintext or a self-signed certificate.
 */
export async function openImap(login: ImapLogin): Promise<Source> {
	const host = login.host.trim().toLowerCase();
	if (MICROSOFT.test(host))
		throw new ImportError(
			"unsupported",
			"Microsoft 365 and Outlook.com no longer allow passwords over IMAP, so Atto can't import from them yet.",
		);
	let client: ImapFlow;
	try {
		const { address, internal } = await resolvePublic(host);
		if (!internal && !PORTS.has(login.port))
			throw new ImportError(
				"refused",
				"Use port 993, or 143 if your old host only offers STARTTLS.",
			);
		const secure = login.port === 993;
		client = new ImapFlow({
			host: address,
			port: login.port,
			...(isIP(host) ? {} : { servername: host }),
			secure,
			// STARTTLS is required on a public host, opportunistic on a private one.
			doSTARTTLS: secure ? undefined : internal ? undefined : true,
			tls: { rejectUnauthorized: !internal, minVersion: "TLSv1.2" },
			auth: { user: login.username, pass: login.password },
			logger: false,
			disableAutoIdle: true,
			connectionTimeout: 15_000,
			greetingTimeout: 15_000,
			socketTimeout: 5 * 60_000,
		});
		client.on("error", () => undefined);
		await client.connect();
	} catch (error) {
		throw explain(error, { ...login, host });
	}
	return imapSource(client);
}

function imapSource(client: ImapFlow): Source {
	return {
		async folders() {
			return (await client.list()).map((folder) => ({
				path: folder.path,
				delimiter: folder.delimiter,
				specialUse: folder.specialUse,
				flags: folder.flags,
			}));
		},
		async messages(folder) {
			const lock = await client.getMailboxLock(folder, { readOnly: true });
			try {
				const list: SourceMessage[] = [];
				if (typeof client.mailbox === "object" && client.mailbox.exists === 0)
					return list;
				for await (const message of client.fetch(
					"1:*",
					{ uid: true, flags: true, internalDate: true, size: true },
					{ uid: false },
				))
					list.push({
						uid: message.uid,
						size: message.size ?? 0,
						receivedAt: new Date(message.internalDate ?? Date.now()),
						flags: message.flags ?? new Set(),
					});
				return list;
			} finally {
				lock.release();
			}
		},
		async *download(folder, uids) {
			const lock = await client.getMailboxLock(folder, { readOnly: true });
			try {
				for await (const message of client.fetch(
					uids.join(","),
					{ uid: true, source: true },
					{ uid: true },
				))
					if (message.source)
						yield { uid: message.uid, raw: new Uint8Array(message.source) };
			} finally {
				lock.release();
			}
		},
		async close() {
			if (client.usable) await client.logout().catch(() => client.close());
			else client.close();
		},
	};
}

import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	spyOn,
	test,
} from "bun:test";
import { createServer, type Server, type Socket } from "node:net";
import { inspect } from "node:util";

import { createDb } from "@mail/db";
import { runMigrations } from "@mail/db/migrate";
import { user } from "@mail/db/schema/auth";
import { mailbox } from "@mail/db/schema/mail";
import { workspace, workspaceMember } from "@mail/db/schema/workspace";
import { sealSecret } from "@mail/jmap/crypto";
import { call, ORPCError } from "@orpc/server";

import { createMailConfig } from "../src/context";
import { ImportError, openImap } from "../src/imap-source";
import { logError } from "../src/index";
import {
	type ImportItem,
	type ImportJob,
	planFolders,
	runImport,
	type Source,
	type SourceFolder,
	type SourceMessage,
	type Target,
} from "../src/mail-import";
import { network } from "../src/network";
import {
	MAX_FAILED_LOGINS,
	mailImportRouter,
} from "../src/routers/mail-import";

const PASSWORD = "hunter2-old-host-secret";

const folder = (
	path: string,
	opts: { specialUse?: string; flags?: string[]; delimiter?: string } = {},
): SourceFolder => ({
	path,
	delimiter: opts.delimiter ?? ".",
	specialUse: opts.specialUse,
	flags: new Set(opts.flags ?? []),
});

describe("folder mapping", () => {
	test("cPanel folders without SPECIAL-USE land by name, custom ones nested", () => {
		const plans = planFolders([
			folder("INBOX"),
			folder("INBOX.Sent"),
			folder("INBOX.Drafts"),
			folder("INBOX.Trash"),
			folder("INBOX.spam"),
			folder("INBOX.Archive"),
			folder("INBOX.Clients", { flags: ["\\Noselect"] }),
			folder("INBOX.Clients.Acme"),
		]);
		expect(plans).toEqual([
			{ source: "INBOX", target: { role: "inbox" } },
			{ source: "INBOX.Sent", target: { role: "sent" } },
			{ source: "INBOX.Drafts", target: { role: "drafts" } },
			{ source: "INBOX.Trash", target: { role: "trash" } },
			{ source: "INBOX.spam", target: { role: "junk" } },
			{ source: "INBOX.Archive", target: { role: "archive" } },
			{ source: "INBOX.Clients.Acme", target: { path: ["Clients", "Acme"] } },
		]);
	});

	test("SPECIAL-USE wins over names; a second claimant and virtual folders don't take the role", () => {
		const plans = planFolders([
			folder("Inbox", { delimiter: "/" }),
			folder("Sent Items", { delimiter: "/", specialUse: "\\Sent" }),
			folder("Sent", { delimiter: "/" }),
			folder("Deleted Messages", { delimiter: "/" }),
			folder("[Gmail]/All Mail", { delimiter: "/", specialUse: "\\All" }),
			folder("Old Trash", { delimiter: "/", specialUse: "\\Trash" }),
		]);
		expect(plans).toEqual([
			{ source: "Inbox", target: { role: "inbox" } },
			{ source: "Sent Items", target: { role: "sent" } },
			{ source: "Sent", target: { path: ["Sent"] } },
			{ source: "Deleted Messages", target: { path: ["Deleted Messages"] } },
			{ source: "Old Trash", target: { role: "trash" } },
		]);
	});
});

/** A source mailbox in memory: folder path to messages with their raw bytes. */
function memorySource(
	folders: Record<string, { raw: string; at: string; flags?: string[] }[]>,
): Source {
	const list = Object.fromEntries(
		Object.entries(folders).map(([path, messages]) => [
			path,
			messages.map((message, index) => ({
				uid: index + 1,
				raw: new TextEncoder().encode(message.raw),
				receivedAt: new Date(message.at),
				flags: new Set(message.flags ?? []),
			})),
		]),
	);
	return {
		async folders() {
			return Object.keys(list).map((path) => folder(path));
		},
		async messages(path): Promise<SourceMessage[]> {
			return (list[path] ?? []).map(({ uid, raw, receivedAt, flags }) => ({
				uid,
				size: raw.length,
				receivedAt,
				flags,
			}));
		},
		async *download(path, uids) {
			for (const message of list[path] ?? [])
				if (uids.includes(message.uid))
					yield { uid: message.uid, raw: new Uint8Array(message.raw) };
		},
		async close() {},
	};
}

type Stored = ImportItem & { mailboxId: string; size: number };

/** An Atto mailbox in memory. */
function memoryTarget() {
	const blobs = new Map<string, number>();
	const emails: Stored[] = [];
	const boxes = new Map<string, string>();
	const target: Target = {
		async mailbox(plan) {
			const key = "role" in plan ? `role:${plan.role}` : plan.path.join("/");
			if (!boxes.has(key)) boxes.set(key, `box-${boxes.size}`);
			return boxes.get(key) as string;
		},
		async existing(mailboxId, from, to) {
			return emails
				.filter(
					(email) =>
						email.mailboxId === mailboxId &&
						email.receivedAt.getTime() >=
							Math.floor(from.getTime() / 1000) * 1000 &&
						email.receivedAt.getTime() <
							(Math.floor(to.getTime() / 1000) + 1) * 1000,
				)
				.map(({ receivedAt, size }) => ({ receivedAt, size }));
		},
		async upload(raw) {
			const id = `blob-${blobs.size}`;
			blobs.set(id, raw.length);
			return id;
		},
		async import(mailboxId, items) {
			for (const item of items)
				emails.push({ ...item, mailboxId, size: blobs.get(item.blobId) ?? 0 });
			return items.map(() => ({ ok: true as const }));
		},
	};
	return { target, emails, boxes };
}

const newJob = (): ImportJob => ({
	status: "copying",
	host: "mail.example.com",
	username: "me@example.com",
	startedAt: new Date(),
	finishedAt: null,
	folders: [],
	error: null,
	problems: [],
});

const mail = (subject: string, id: string | null) =>
	[
		`Subject: ${subject}`,
		...(id ? [`Message-ID: <${id}>`] : []),
		"",
		"body",
		"",
	].join("\r\n");

describe("idempotency", () => {
	const folders = {
		INBOX: [
			{
				raw: mail("read", "a@x"),
				at: "2019-03-14T09:26:53Z",
				flags: ["\\Seen"],
			},
			{
				raw: mail("flagged", "b@x"),
				at: "2020-07-01T15:00:00Z",
				flags: ["\\Flagged"],
			},
			{
				raw: mail("no id", null),
				at: "2018-01-05T12:00:07Z",
				flags: ["\\Seen", "\\Answered"],
			},
			// Two copies of one message delivered in the same second.
			{ raw: mail("twice", "c@x"), at: "2021-01-01T00:00:00Z" },
			{ raw: mail("twice", "c@x"), at: "2021-01-01T00:00:00Z" },
			// Two different messages in one second.
			{ raw: mail("short", "f@x"), at: "2022-02-02T00:00:00Z" },
			{ raw: mail("a longer one", "g@x"), at: "2022-02-02T00:00:00Z" },
			{
				raw: mail("deleted", "d@x"),
				at: "2021-01-02T00:00:00Z",
				flags: ["\\Deleted"],
			},
		],
		"INBOX.Sent": [
			{
				raw: mail("sent", "e@x"),
				at: "2021-11-20T10:02:11Z",
				flags: ["\\Seen"],
			},
		],
	};
	const totals = (job: ImportJob) =>
		job.folders.reduce(
			(sum, f) => ({
				copied: sum.copied + f.copied,
				skipped: sum.skipped + f.skipped,
			}),
			{ copied: 0, skipped: 0 },
		);

	test("a second run copies nothing, messages without a Message-ID included", async () => {
		const { target, emails } = memoryTarget();
		const first = newJob();
		await runImport(
			first,
			memorySource(folders),
			target,
			new AbortController().signal,
		);
		expect(first.status).toBe("done");
		expect(totals(first)).toEqual({ copied: 8, skipped: 0 });
		expect(
			emails.find(
				(email) =>
					email.receivedAt.toISOString() === "2018-01-05T12:00:07.000Z",
			)?.keywords,
		).toEqual({ $seen: true, $answered: true });

		const second = newJob();
		await runImport(
			second,
			memorySource(folders),
			target,
			new AbortController().signal,
		);
		expect(second.status).toBe("done");
		expect(totals(second)).toEqual({ copied: 0, skipped: 8 });
		expect(emails).toHaveLength(8);
	});

	test("after a run that stopped part way, only the rest is copied", async () => {
		const { target, emails } = memoryTarget();
		const inbox = await target.mailbox({ role: "inbox" });
		const encode = (raw: string) => new TextEncoder().encode(raw);
		await target.import(inbox, [
			{
				blobId: await target.upload(encode(mail("twice", "c@x"))),
				keywords: {},
				receivedAt: new Date("2021-01-01T00:00:00Z"),
			},
			{
				blobId: await target.upload(encode(mail("a longer one", "g@x"))),
				keywords: {},
				receivedAt: new Date("2022-02-02T00:00:00Z"),
			},
		]);
		const job = newJob();
		await runImport(
			job,
			memorySource(folders),
			target,
			new AbortController().signal,
		);
		expect(totals(job)).toEqual({ copied: 6, skipped: 2 });
		expect(emails).toHaveLength(8);
		// The one copied in that second is the one that was missing.
		expect(
			emails
				.filter((email) => email.receivedAt.getFullYear() === 2022)
				.map((email) => email.size)
				.sort(),
		).toEqual(
			[mail("short", "f@x").length, mail("a longer one", "g@x").length].sort(),
		);
	});
});

/** A stand-in IMAP server that refuses every sign-in, and counts connections. */
function refusingImap() {
	const state = { connections: 0, server: null as Server | null, port: 0 };
	const sockets = new Set<Socket>();
	state.server = createServer((socket) => {
		state.connections++;
		sockets.add(socket);
		socket.on("close", () => sockets.delete(socket));
		socket.on("error", () => undefined);
		socket.write("* OK [CAPABILITY IMAP4rev1] ready\r\n");
		let buffer = "";
		socket.on("data", (chunk) => {
			buffer += chunk.toString();
			let end = buffer.indexOf("\r\n");
			while (end >= 0) {
				const [tag, command = ""] = buffer.slice(0, end).split(" ");
				buffer = buffer.slice(end + 2);
				end = buffer.indexOf("\r\n");
				const verb = command.toUpperCase();
				if (verb === "CAPABILITY")
					socket.write(`* CAPABILITY IMAP4rev1\r\n${tag} OK done\r\n`);
				else if (verb === "LOGIN" || verb === "AUTHENTICATE")
					socket.write(
						`${tag} NO [AUTHENTICATIONFAILED] Invalid credentials\r\n`,
					);
				else if (verb === "LOGOUT") {
					socket.write(`* BYE\r\n${tag} OK bye\r\n`);
					socket.end();
				} else socket.write(`${tag} OK done\r\n`);
			}
		});
	});
	return {
		state,
		start: () =>
			new Promise<void>((resolve) =>
				state.server?.listen(0, "127.0.0.1", () => {
					const address = state.server?.address();
					state.port =
						typeof address === "object" && address ? address.port : 0;
					resolve();
				}),
			),
		stop: () => {
			for (const socket of sockets) socket.destroy();
			state.server?.close();
		},
	};
}

const imap = refusingImap();
beforeAll(() => imap.start());
afterAll(() => imap.stop());
afterEach(() => {
	network.allowInternal = false;
});

describe("private networks", () => {
	test("a host inside a private network is refused before any connection", async () => {
		for (const host of ["127.0.0.1", "localhost"]) {
			const before = imap.state.connections;
			const error = await openImap({
				host,
				port: imap.state.port,
				username: "me",
				password: PASSWORD,
			}).catch((caught) => caught);
			expect(error).toBeInstanceOf(ImportError);
			expect((error as ImportError).kind).toBe("private-network");
			expect(imap.state.connections).toBe(before);
		}
	});

	test("the same host is reached once tests allow it", async () => {
		network.allowInternal = true;
		const before = imap.state.connections;
		const error = await openImap({
			host: "127.0.0.1",
			port: imap.state.port,
			username: "me",
			password: PASSWORD,
		}).catch((caught) => caught);
		expect((error as ImportError).kind).toBe("wrong-password");
		expect(imap.state.connections).toBe(before + 1);
	});
});

describe("the import API", async () => {
	const db = createDb({ DATABASE_URL: ":memory:" });
	await runMigrations(
		db,
		new URL("../../db/src/migrations", import.meta.url).pathname,
	);
	const mailConfig = createMailConfig({
		STALWART_URL: "http://127.0.0.1:9",
		STALWART_ADMIN_USER: "admin",
		STALWART_ADMIN_PASSWORD: "admin",
		BETTER_AUTH_SECRET: "x".repeat(32),
		BETTER_AUTH_URL: "http://localhost",
	});
	for (const id of ["one", "two"]) {
		await db.insert(user).values({ id, name: id, email: `${id}@imp-a.test` });
		await db.insert(workspace).values({ id: `ws-${id}`, name: id });
		await db
			.insert(workspaceMember)
			.values({ workspaceId: `ws-${id}`, userId: id, role: "owner" });
		await db.insert(mailbox).values({
			id: `box-${id}`,
			userId: id,
			workspaceId: `ws-${id}`,
			email: `${id}@imp-a.test`,
			displayName: id,
			accountId: id,
			secret: sealSecret("pw", mailConfig.secretKey),
		});
	}
	const context = (id: string) =>
		({ db, mail: mailConfig, session: { user: { id } } }) as never;
	const start = (id: string, mailboxId: string, host = "127.0.0.1") =>
		call(
			mailImportRouter.start,
			{
				mailboxId,
				host,
				port: imap.state.port,
				username: "me",
				password: PASSWORD,
			},
			{ context: context(id) },
		);

	test("only into an address of your own workspace", async () => {
		network.allowInternal = true;
		const error = await start("one", "box-two").catch((caught) => caught);
		expect((error as ORPCError<string, unknown>).code).toBe("NOT_FOUND");
		for (const procedure of [
			mailImportRouter.status,
			mailImportRouter.cancel,
		]) {
			const refused = await call(
				procedure,
				{ mailboxId: "box-two" },
				{ context: context("one") },
			).catch((caught) => caught);
			expect((refused as ORPCError<string, unknown>).code).toBe("NOT_FOUND");
		}
	});

	test(`stops trying after ${MAX_FAILED_LOGINS} wrong passwords in an hour`, async () => {
		network.allowInternal = true;
		for (let attempt = 0; attempt < MAX_FAILED_LOGINS; attempt++) {
			const error = await start("one", "box-one").catch((caught) => caught);
			expect((error as ORPCError<string, unknown>).code).toBe("BAD_REQUEST");
			expect((error as ORPCError<string, { kind: string }>).data?.kind).toBe(
				"wrong-password",
			);
		}
		const before = imap.state.connections;
		const error = await start("one", "box-one").catch((caught) => caught);
		expect((error as ORPCError<string, unknown>).code).toBe(
			"TOO_MANY_REQUESTS",
		);
		expect(imap.state.connections).toBe(before);
		// Another workspace is not held back.
		const other = await start("two", "box-two").catch((caught) => caught);
		expect((other as ORPCError<string, { kind: string }>).data?.kind).toBe(
			"wrong-password",
		);
	});

	test("the password reaches no log, a refused input included", async () => {
		network.allowInternal = true;
		const lines: string[] = [];
		const capture = (...args: unknown[]) => {
			lines.push(
				args
					.map((arg) =>
						// What console prints for it.
						typeof arg === "string" ? arg : inspect(arg),
					)
					.join(" "),
			);
		};
		const spies = ["error", "log", "warn", "info"].map((name) =>
			spyOn(console, name as "error").mockImplementation(capture),
		);
		try {
			for (const host of ["127.0.0.1", "not a host!", "localhost"]) {
				network.allowInternal = host !== "localhost";
				const error = await start("two", "box-two", host).catch(
					(caught) => caught,
				);
				expect(error).toBeInstanceOf(ORPCError);
				logError(error);
			}
			// A copy that breaks off logs the error, never what it says.
			const broken = memorySource({ INBOX: [] });
			broken.messages = async () => {
				throw new Error(`NO LOGIN me ${PASSWORD} refused`);
			};
			const job = newJob();
			await runImport(
				job,
				broken,
				memoryTarget().target,
				new AbortController().signal,
			);
			expect(job.status).toBe("failed");
		} finally {
			for (const spy of spies) spy.mockRestore();
		}
		expect(lines.length).toBeGreaterThanOrEqual(4);
		expect(lines.join("\n")).not.toContain(PASSWORD);
	});
});

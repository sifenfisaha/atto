import {
	assertSet,
	type Invocation,
	type JmapClient,
	JmapError,
} from "./client";

export type Address = { name: string | null; email: string };

export type Folder = {
	id: string;
	name: string;
	role: string | null;
	parentId: string | null;
	sortOrder: number;
	totalEmails: number;
	unreadEmails: number;
	totalThreads: number;
	unreadThreads: number;
};

export type ThreadSummary = {
	id: string;
	/** The newest message matching the current view. */
	emailId: string;
	subject: string;
	preview: string;
	participants: Address[];
	to: Address[];
	receivedAt: string;
	messageCount: number;
	unread: boolean;
	starred: boolean;
	draft: boolean;
	hasAttachment: boolean;
};

export type Attachment = {
	blobId: string;
	name: string;
	type: string;
	size: number;
	cid: string | null;
	inline: boolean;
};

export type Message = {
	id: string;
	threadId: string;
	mailboxIds: string[];
	from: Address[];
	to: Address[];
	cc: Address[];
	bcc: Address[];
	replyTo: Address[];
	subject: string;
	sentAt: string | null;
	receivedAt: string;
	messageId: string[];
	references: string[];
	preview: string;
	html: string | null;
	text: string | null;
	attachments: Attachment[];
	unread: boolean;
	starred: boolean;
	draft: boolean;
};

export type Identity = { id: string; name: string; email: string };

export type ThreadFilter = {
	mailboxId?: string;
	starred?: boolean;
	unread?: boolean;
	query?: string;
	/** Mailboxes to leave out when no mailbox is selected (trash, junk). */
	excludeMailboxIds?: string[];
};

export type ThreadAction =
	| "read"
	| "unread"
	| "star"
	| "unstar"
	| "archive"
	| "inbox"
	| "trash"
	| "spam"
	| "delete";

export type OutgoingEmail = {
	from?: string;
	to: Address[];
	cc?: Address[];
	bcc?: Address[];
	subject: string;
	text: string;
	inReplyTo?: string[];
	references?: string[];
	attachments?: { blobId: string; name: string; type: string }[];
	/** Draft to replace (when sending or re-saving an existing draft). */
	draftId?: string;
};

const addresses = (value: unknown): Address[] =>
	Array.isArray(value)
		? value.map((a: { name?: string | null; email?: string }) => ({
				name: a.name?.trim() || null,
				email: a.email ?? "",
			}))
		: [];

const has = (keywords: Record<string, boolean> | undefined, keyword: string) =>
	Boolean(keywords?.[keyword]);

export async function listFolders(client: JmapClient): Promise<Folder[]> {
	const { accountId } = await client.session();
	const result = await client.request([
		["Mailbox/get", { accountId, ids: null }, "m"],
	]);
	const list = (result.get("m")?.list ?? []) as Record<string, any>[];
	return list.map((m) => ({
		id: m.id,
		name: m.name,
		role: m.role ?? null,
		parentId: m.parentId ?? null,
		sortOrder: m.sortOrder ?? 0,
		totalEmails: m.totalEmails ?? 0,
		unreadEmails: m.unreadEmails ?? 0,
		totalThreads: m.totalThreads ?? 0,
		unreadThreads: m.unreadThreads ?? 0,
	}));
}

export async function createFolder(
	client: JmapClient,
	name: string,
	role?: string,
) {
	const { accountId } = await client.session();
	const result = await client.request([
		[
			"Mailbox/set",
			{
				accountId,
				create: { f: { name, role: role ?? null, parentId: null } },
			},
			"c",
		],
	]);
	assertSet(result.get("c"), "Create folder");
	return result.get("c")?.created?.f?.id as string;
}

export async function renameFolder(
	client: JmapClient,
	id: string,
	name: string,
) {
	const { accountId } = await client.session();
	const result = await client.request([
		["Mailbox/set", { accountId, update: { [id]: { name } } }, "u"],
	]);
	assertSet(result.get("u"), "Rename folder");
}

export async function deleteFolder(client: JmapClient, id: string) {
	const { accountId } = await client.session();
	const result = await client.request([
		[
			"Mailbox/set",
			{ accountId, destroy: [id], onDestroyRemoveEmails: true },
			"d",
		],
	]);
	assertSet(result.get("d"), "Delete folder");
}

function buildFilter(filter: ThreadFilter) {
	const conditions: Record<string, unknown>[] = [];
	if (filter.mailboxId) conditions.push({ inMailbox: filter.mailboxId });
	else if (filter.excludeMailboxIds?.length) {
		conditions.push({ inMailboxOtherThan: filter.excludeMailboxIds });
	}
	if (filter.starred) conditions.push({ hasKeyword: "$flagged" });
	if (filter.unread) conditions.push({ notKeyword: "$seen" });
	if (filter.query?.trim()) conditions.push({ text: filter.query.trim() });
	if (conditions.length === 0) return undefined;
	if (conditions.length === 1) return conditions[0];
	return { operator: "AND", conditions };
}

export async function listThreads(
	client: JmapClient,
	filter: ThreadFilter,
	page: { position: number; limit: number },
): Promise<{ threads: ThreadSummary[]; total: number; position: number }> {
	const { accountId } = await client.session();
	const result = await client.request([
		[
			"Email/query",
			{
				accountId,
				filter: buildFilter(filter),
				sort: [{ property: "receivedAt", isAscending: false }],
				collapseThreads: true,
				position: page.position,
				limit: page.limit,
				calculateTotal: true,
			},
			"q",
		],
		[
			"Email/get",
			{
				accountId,
				"#ids": { resultOf: "q", name: "Email/query", path: "/ids" },
				properties: ["threadId"],
			},
			"e",
		],
		[
			"Thread/get",
			{
				accountId,
				"#ids": { resultOf: "e", name: "Email/get", path: "/list/*/threadId" },
			},
			"t",
		],
		[
			"Email/get",
			{
				accountId,
				"#ids": { resultOf: "t", name: "Thread/get", path: "/list/*/emailIds" },
				properties: [
					"threadId",
					"keywords",
					"from",
					"to",
					"subject",
					"receivedAt",
					"preview",
					"hasAttachment",
				],
			},
			"m",
		],
	]);

	const ids = (result.get("q")?.ids ?? []) as string[];
	const emails = (result.get("m")?.list ?? []) as Record<string, any>[];
	const byId = new Map(emails.map((e) => [e.id as string, e]));
	const byThread = new Map<string, Record<string, any>[]>();
	for (const email of emails) {
		const group = byThread.get(email.threadId) ?? [];
		group.push(email);
		byThread.set(email.threadId, group);
	}

	const threads: ThreadSummary[] = [];
	for (const id of ids) {
		const head = byId.get(id);
		if (!head) continue;
		const members = (byThread.get(head.threadId) ?? [head]).sort((a, b) =>
			String(a.receivedAt).localeCompare(String(b.receivedAt)),
		);
		const seen = new Set<string>();
		const participants: Address[] = [];
		for (const member of members) {
			for (const from of addresses(member.from)) {
				const key = from.email.toLowerCase();
				if (seen.has(key)) continue;
				seen.add(key);
				participants.push(from);
			}
		}
		threads.push({
			id: head.threadId,
			emailId: head.id,
			subject: head.subject ?? "",
			preview: head.preview ?? "",
			participants,
			to: addresses(head.to),
			receivedAt: head.receivedAt,
			messageCount: members.length,
			unread: members.some(
				(m) => !has(m.keywords, "$seen") && !has(m.keywords, "$draft"),
			),
			starred: members.some((m) => has(m.keywords, "$flagged")),
			draft: has(head.keywords, "$draft"),
			hasAttachment: members.some((m) => m.hasAttachment),
		});
	}

	return {
		threads,
		total: (result.get("q")?.total as number | undefined) ?? threads.length,
		position: page.position,
	};
}

const BODY_PROPERTIES = [
	"threadId",
	"mailboxIds",
	"keywords",
	"from",
	"to",
	"cc",
	"bcc",
	"replyTo",
	"subject",
	"sentAt",
	"receivedAt",
	"messageId",
	"references",
	"preview",
	"htmlBody",
	"textBody",
	"attachments",
	"bodyValues",
];

function toMessage(email: Record<string, any>): Message {
	const values = (email.bodyValues ?? {}) as Record<string, { value: string }>;
	const htmlPart = (email.htmlBody ?? []).find(
		(p: any) => p.type === "text/html",
	);
	const textPart = (email.textBody ?? []).find(
		(p: any) => p.type === "text/plain",
	);
	const attachments: Attachment[] = (email.attachments ?? []).map(
		(part: any) => ({
			blobId: part.blobId,
			name: part.name || "attachment",
			type: part.type || "application/octet-stream",
			size: part.size ?? 0,
			cid: part.cid ?? null,
			inline: part.disposition === "inline" && Boolean(part.cid),
		}),
	);
	return {
		id: email.id,
		threadId: email.threadId,
		mailboxIds: Object.keys(email.mailboxIds ?? {}),
		from: addresses(email.from),
		to: addresses(email.to),
		cc: addresses(email.cc),
		bcc: addresses(email.bcc),
		replyTo: addresses(email.replyTo),
		subject: email.subject ?? "",
		sentAt: email.sentAt ?? null,
		receivedAt: email.receivedAt,
		messageId: email.messageId ?? [],
		references: email.references ?? [],
		preview: email.preview ?? "",
		html: htmlPart ? (values[htmlPart.partId]?.value ?? null) : null,
		text: textPart ? (values[textPart.partId]?.value ?? null) : null,
		attachments,
		unread: !has(email.keywords, "$seen"),
		starred: has(email.keywords, "$flagged"),
		draft: has(email.keywords, "$draft"),
	};
}

export async function getThread(
	client: JmapClient,
	threadId: string,
): Promise<Message[]> {
	const { accountId } = await client.session();
	const result = await client.request([
		["Thread/get", { accountId, ids: [threadId] }, "t"],
		[
			"Email/get",
			{
				accountId,
				"#ids": { resultOf: "t", name: "Thread/get", path: "/list/*/emailIds" },
				properties: BODY_PROPERTIES,
				bodyProperties: [
					"partId",
					"blobId",
					"size",
					"name",
					"type",
					"disposition",
					"cid",
				],
				fetchHTMLBodyValues: true,
				fetchTextBodyValues: true,
				maxBodyValueBytes: 2_000_000,
			},
			"m",
		],
	]);
	const list = (result.get("m")?.list ?? []) as Record<string, any>[];
	return list
		.map(toMessage)
		.sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
}

/**
 * Messages delivered after a moment, newest first. Looks in Junk as well as
 * the inbox: the spam filter can file a first message from a new sender
 * there, and it still arrived.
 */
export async function receivedSince(
	client: JmapClient,
	after: Date,
	limit = 10,
): Promise<
	{ from: Address[]; subject: string; receivedAt: string; junk: boolean }[]
> {
	const { accountId } = await client.session();
	const boxes = await client.request([
		["Mailbox/get", { accountId, ids: null, properties: ["role"] }, "b"],
	]);
	const roles = new Map(
		((boxes.get("b")?.list ?? []) as { id: string; role?: string | null }[])
			.filter((box) => box.role === "inbox" || box.role === "junk")
			.map((box) => [box.id, box.role]),
	);
	if (roles.size === 0) return [];
	const result = await client.request([
		[
			"Email/query",
			{
				accountId,
				filter: {
					operator: "AND",
					conditions: [
						{ after: after.toISOString() },
						{
							operator: "OR",
							conditions: [...roles.keys()].map((id) => ({ inMailbox: id })),
						},
					],
				},
				sort: [{ property: "receivedAt", isAscending: false }],
				limit,
			},
			"q",
		],
		[
			"Email/get",
			{
				accountId,
				"#ids": { resultOf: "q", name: "Email/query", path: "/ids" },
				properties: ["from", "subject", "receivedAt", "mailboxIds"],
			},
			"m",
		],
	]);
	const list = (result.get("m")?.list ?? []) as {
		from?: unknown;
		subject?: string | null;
		receivedAt: string;
		mailboxIds?: Record<string, boolean>;
	}[];
	return list
		.map((email) => ({
			from: addresses(email.from),
			subject: email.subject ?? "",
			receivedAt: email.receivedAt,
			junk: !Object.keys(email.mailboxIds ?? {}).some(
				(id) => roles.get(id) === "inbox",
			),
		}))
		.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

export async function listIdentities(client: JmapClient): Promise<Identity[]> {
	const { accountId } = await client.session();
	const result = await client.request([
		["Identity/get", { accountId, ids: null }, "i"],
	]);
	return ((result.get("i")?.list ?? []) as Record<string, any>[]).map((i) => ({
		id: i.id,
		name: i.name ?? "",
		email: i.email,
	}));
}

async function resolveIdentity(
	client: JmapClient,
	accountId: string,
	from?: string,
) {
	const identities = await listIdentities(client);
	// Aliases have identities too, so default to the account's own address
	// rather than whichever identity the server lists first.
	const { username } = await client.session();
	const wanted = (from ?? username).toLowerCase();
	const match =
		identities.find((i) => i.email.toLowerCase() === wanted) ??
		(from ? undefined : identities[0]);
	if (match) return match;
	if (!from)
		throw new JmapError(
			"noIdentity",
			"This mailbox has no sending identity",
			400,
		);

	// Sending from an alias for the first time: register it as an identity.
	const name = identities[0]?.name ?? "";
	const result = await client.request([
		["Identity/set", { accountId, create: { i: { name, email: from } } }, "c"],
	]);
	assertSet(result.get("c"), "Send from alias");
	return {
		id: result.get("c")?.created?.i?.id as string,
		name,
		email: from as string,
	};
}

function draftObject(
	email: OutgoingEmail,
	identity: Identity,
	draftsId: string,
) {
	// Stalwart rejects null for optional headers, so only set what is present.
	const draft: Record<string, unknown> = {
		mailboxIds: { [draftsId]: true },
		keywords: { $draft: true, $seen: true },
		from: [{ name: identity.name || null, email: identity.email }],
		subject: email.subject,
		bodyValues: { body: { value: email.text } },
		textBody: [{ partId: "body", type: "text/plain" }],
	};
	if (email.to.length) draft.to = email.to;
	if (email.cc?.length) draft.cc = email.cc;
	if (email.bcc?.length) draft.bcc = email.bcc;
	if (email.inReplyTo?.length) draft.inReplyTo = email.inReplyTo;
	if (email.references?.length) draft.references = email.references;
	if (email.attachments?.length) {
		draft.attachments = email.attachments.map((a) => ({
			blobId: a.blobId,
			type: a.type,
			name: a.name,
			disposition: "attachment",
		}));
	}
	return draft;
}

async function ensureFolder(
	client: JmapClient,
	folders: Folder[],
	role: string,
	name: string,
) {
	const existing = folders.find((f) => f.role === role);
	if (existing) return existing.id;
	return createFolder(client, name, role);
}

export async function saveDraft(
	client: JmapClient,
	email: OutgoingEmail,
): Promise<string> {
	const { accountId } = await client.session();
	const folders = await listFolders(client);
	const draftsId = await ensureFolder(client, folders, "drafts", "Drafts");
	const identity = await resolveIdentity(client, accountId, email.from);
	const result = await client.request([
		[
			"Email/set",
			{
				accountId,
				create: { draft: draftObject(email, identity, draftsId) },
				destroy: email.draftId ? [email.draftId] : undefined,
			},
			"c",
		],
	]);
	const created = result.get("c")?.created?.draft?.id as string | undefined;
	if (!created) assertSet(result.get("c"), "Save draft");
	return created as string;
}

export async function sendEmail(
	client: JmapClient,
	email: OutgoingEmail,
): Promise<string> {
	if (
		email.to.length + (email.cc?.length ?? 0) + (email.bcc?.length ?? 0) ===
		0
	) {
		throw new JmapError("noRecipients", "Add at least one recipient", 400);
	}
	const { accountId } = await client.session();
	const folders = await listFolders(client);
	const draftsId = await ensureFolder(client, folders, "drafts", "Drafts");
	const sentId = await ensureFolder(client, folders, "sent", "Sent");
	const identity = await resolveIdentity(client, accountId, email.from);

	// Amazon SES replaces the Message-ID of the mail it delivers, so a reply
	// from outside points at an id this mailbox never stored. Replies copy the
	// References header, so carry our own id there as well and the reply still
	// joins the thread.
	const messageId = `${crypto.randomUUID()}@${identity.email.split("@")[1]}`;
	const draft = {
		...draftObject(email, identity, draftsId),
		messageId: [messageId],
		references: [...(email.references ?? []), messageId],
	};

	const result = await client.request([
		["Email/set", { accountId, create: { draft } }, "c"],
		[
			"EmailSubmission/set",
			{
				accountId,
				create: { send: { identityId: identity.id, emailId: "#draft" } },
				onSuccessUpdateEmail: {
					"#send": {
						[`mailboxIds/${draftsId}`]: null,
						[`mailboxIds/${sentId}`]: true,
						"keywords/$draft": null,
					},
				},
			},
			"s",
		],
	]);
	assertSet(result.get("c"), "Send");
	assertSet(result.get("s"), "Send");

	if (email.draftId) {
		await client
			.request([["Email/set", { accountId, destroy: [email.draftId] }, "d"]])
			.catch(() => undefined);
	}
	return result.get("c")?.created?.draft?.id as string;
}

/** Applies an action to every relevant message of the given threads. */
export async function updateThreads(
	client: JmapClient,
	threadIds: string[],
	action: ThreadAction,
	fromMailboxId?: string,
) {
	if (threadIds.length === 0) return;
	const { accountId } = await client.session();
	const calls: Invocation[] = [
		["Thread/get", { accountId, ids: threadIds }, "t"],
		[
			"Email/get",
			{
				accountId,
				"#ids": { resultOf: "t", name: "Thread/get", path: "/list/*/emailIds" },
				properties: ["threadId", "mailboxIds", "keywords", "receivedAt"],
			},
			"m",
		],
		[
			"Mailbox/get",
			{ accountId, ids: null, properties: ["role", "name"] },
			"f",
		],
	];
	const result = await client.request(calls);
	const emails = (result.get("m")?.list ?? []) as Record<string, any>[];
	const folders = (result.get("f")?.list ?? []) as {
		id: string;
		role: string | null;
	}[];
	const roleId = (role: string) => folders.find((f) => f.role === role)?.id;

	const update: Record<string, Record<string, unknown>> = {};
	let destroy: string[] | undefined;

	if (action === "read" || action === "star" || action === "unstar") {
		const patch =
			action === "read"
				? { "keywords/$seen": true }
				: { "keywords/$flagged": action === "star" ? true : null };
		for (const email of emails) update[email.id] = patch;
	} else if (action === "unread") {
		// Mark only the newest message of each thread, like other mail clients.
		const newest = new Map<string, Record<string, any>>();
		for (const email of emails) {
			const current = newest.get(email.threadId);
			if (!current || String(email.receivedAt) > String(current.receivedAt)) {
				newest.set(email.threadId, email);
			}
		}
		for (const email of newest.values())
			update[email.id] = { "keywords/$seen": null };
	} else if (action === "delete") {
		destroy = emails
			.filter((e) => !fromMailboxId || e.mailboxIds?.[fromMailboxId])
			.map((e) => e.id);
	} else {
		const target = {
			archive: { role: "archive", name: "Archive" },
			inbox: { role: "inbox", name: "Inbox" },
			trash: { role: "trash", name: "Trash" },
			spam: { role: "junk", name: "Junk Mail" },
		}[action];
		const targetId =
			roleId(target.role) ??
			(await createFolder(client, target.name, target.role));
		const keep = new Set(
			[roleId("sent"), roleId("drafts")].filter(Boolean) as string[],
		);
		for (const email of emails) {
			const current = Object.keys(email.mailboxIds ?? {});
			if (current.includes(targetId)) continue;
			if (fromMailboxId) {
				if (!current.includes(fromMailboxId)) continue;
			} else if (action !== "trash" && current.every((id) => keep.has(id))) {
				// Leave sent mail and drafts where they are when filing a conversation.
				continue;
			}
			update[email.id] = { mailboxIds: { [targetId]: true } };
		}
	}

	if (Object.keys(update).length === 0 && !destroy?.length) return;
	const set = await client.request([
		[
			"Email/set",
			{
				accountId,
				update: Object.keys(update).length ? update : undefined,
				destroy: destroy?.length ? destroy : undefined,
			},
			"u",
		],
	]);
	assertSet(set.get("u"), "Update");
}

/** Permanently removes everything in a folder (used for Trash and Spam). */
export async function emptyFolder(client: JmapClient, mailboxId: string) {
	const { accountId } = await client.session();
	for (let round = 0; round < 50; round++) {
		const query = await client.request([
			[
				"Email/query",
				{ accountId, filter: { inMailbox: mailboxId }, limit: 500 },
				"q",
			],
		]);
		const ids = (query.get("q")?.ids ?? []) as string[];
		if (ids.length === 0) return;
		const set = await client.request([
			["Email/set", { accountId, destroy: ids }, "d"],
		]);
		assertSet(set.get("d"), "Empty folder");
	}
}

/** Permanently deletes individual messages (used to discard drafts). */
export async function destroyEmails(client: JmapClient, emailIds: string[]) {
	if (emailIds.length === 0) return;
	const { accountId } = await client.session();
	const set = await client.request([
		["Email/set", { accountId, destroy: emailIds }, "d"],
	]);
	assertSet(set.get("d"), "Delete");
}

/** Changes the name shown on mail sent from an identity. */
export async function setIdentityName(
	client: JmapClient,
	identityId: string,
	name: string,
) {
	const { accountId } = await client.session();
	const result = await client.request([
		["Identity/set", { accountId, update: { [identityId]: { name } } }, "u"],
	]);
	assertSet(result.get("u"), "Rename sender");
}

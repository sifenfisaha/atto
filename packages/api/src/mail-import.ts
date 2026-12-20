/**
 * "Import old mail": copies every folder of a mailbox at the customer's old
 * host, over IMAP, into their Atto mailbox over JMAP. Mail is copied, never
 * moved, and running it again copies only what is not already there.
 *
 * A job lives in this process only. The source password lives in the open
 * IMAP connection and nowhere else, so a restart ends the job.
 */

/** JMAP mailbox roles a source folder can land in. */
export type Role = "inbox" | "sent" | "drafts" | "trash" | "junk" | "archive";

/** A folder as the source server lists it. */
export type SourceFolder = {
	path: string;
	delimiter: string;
	specialUse?: string;
	flags: Set<string>;
};

/** Where one source folder's mail goes. */
export type FolderPlan = {
	source: string;
	target: { role: Role } | { path: string[] };
};

/** One message as listed, before its body is fetched. */
export type SourceMessage = {
	uid: number;
	size: number;
	receivedAt: Date;
	flags: Set<string>;
};

/** The old host, as the copy reads it. */
export interface Source {
	folders(): Promise<SourceFolder[]>;
	messages(folder: string): Promise<SourceMessage[]>;
	/** Streams the raw RFC 822 bytes of the given messages. */
	download(
		folder: string,
		uids: number[],
	): AsyncIterable<{ uid: number; raw: Uint8Array<ArrayBuffer> }>;
	close(): Promise<void>;
}

export type ImportItem = {
	blobId: string;
	keywords: Record<string, true>;
	receivedAt: Date;
};

export type ImportResult =
	| { ok: true }
	/** `full` when the mailbox has no room left. */
	| { ok: false; reason: string; full: boolean };

/** The Atto mailbox, as the copy writes it. */
export interface Target {
	/** Finds or creates the mailbox a folder plan points at. */
	mailbox(target: FolderPlan["target"]): Promise<string>;
	/** receivedAt and size of every message in the mailbox within [from, to]. */
	existing(
		mailboxId: string,
		from: Date,
		to: Date,
	): Promise<{ receivedAt: Date; size: number }[]>;
	upload(raw: Uint8Array<ArrayBuffer>): Promise<string>;
	import(mailboxId: string, items: ImportItem[]): Promise<ImportResult[]>;
}

/** The target refused a message because the mailbox is full. */
export class QuotaError extends Error {
	constructor() {
		super(
			"Your Atto mailbox is full. Free up space or move to a larger plan, then run the import again: it continues where it stopped.",
		);
		this.name = "QuotaError";
	}
}

/** Larger messages are skipped and counted as failed. */
export const MAX_MESSAGE_BYTES = 50_000_000;
/** Messages fetched from the source and imported together. */
const BATCH_COUNT = 20;
const BATCH_BYTES = 20_000_000;

const ROLE_NAMES: Record<Exclude<Role, "inbox">, string[]> = {
	sent: ["sent", "sent items", "sent messages", "sent mail"],
	drafts: ["drafts", "draft"],
	trash: ["trash", "deleted items", "deleted messages", "deleted", "bin"],
	junk: ["junk", "spam", "junk mail", "junk e-mail", "bulk mail"],
	archive: ["archive", "archives"],
};

const SPECIAL_USE: Record<string, Role> = {
	"\\Sent": "sent",
	"\\Drafts": "drafts",
	"\\Trash": "trash",
	"\\Junk": "junk",
	"\\Archive": "archive",
};

/** Folders that only mirror mail kept elsewhere; copying them would duplicate it. */
const VIRTUAL = new Set(["\\All", "\\Flagged", "\\Important"]);

/** A folder's path below the INBOX namespace some servers (cPanel) put every folder in. */
function segments(folder: SourceFolder): string[] {
	const parts = folder.delimiter
		? folder.path.split(folder.delimiter)
		: [folder.path];
	return parts.length > 1 && parts[0]?.toUpperCase() === "INBOX"
		? parts.slice(1)
		: parts;
}

/**
 * Decides where each source folder's mail goes. INBOX and the folders the
 * server marks as Sent, Drafts, Trash, Junk or Archive go to the mailbox with
 * that role; a server that marks none is matched on common names. Every
 * other folder keeps its name and nesting.
 */
export function planFolders(folders: SourceFolder[]): FolderPlan[] {
	const copied = folders.filter(
		(folder) =>
			!folder.flags.has("\\Noselect") &&
			!folder.flags.has("\\NonExistent") &&
			!VIRTUAL.has(folder.specialUse ?? ""),
	);
	const marked = new Set(
		copied.flatMap((folder) => {
			const role = SPECIAL_USE[folder.specialUse ?? ""];
			return role ? [role] : [];
		}),
	);
	const taken = new Set<Role>();
	const roleOf = (folder: SourceFolder): Role | null => {
		if (folder.path.toUpperCase() === "INBOX") return "inbox";
		const special = SPECIAL_USE[folder.specialUse ?? ""];
		if (special) return special;
		const path = segments(folder);
		if (path.length !== 1) return null;
		const name = path[0]?.toLowerCase() ?? "";
		for (const [role, names] of Object.entries(ROLE_NAMES) as [
			Role,
			string[],
		][])
			if (!marked.has(role) && names.includes(name)) return role;
		return null;
	};
	return copied.map((folder) => {
		const role = roleOf(folder);
		// A second folder claiming a role keeps its own name instead.
		if (role && !taken.has(role)) {
			taken.add(role);
			return { source: folder.path, target: { role } };
		}
		return { source: folder.path, target: { path: segments(folder) } };
	});
}

const KEYWORDS: Record<string, string> = {
	"\\Seen": "$seen",
	"\\Flagged": "$flagged",
	"\\Answered": "$answered",
	"\\Draft": "$draft",
};

export function keywordsOf(flags: Set<string>): Record<string, true> {
	const keywords: Record<string, true> = {};
	for (const flag of flags) {
		const keyword = KEYWORDS[flag];
		if (keyword) keywords[keyword] = true;
	}
	return keywords;
}

/** Received second and size: identical for a message and its imported copy. */
const keyOf = (receivedAt: Date, size: number) =>
	`${Math.floor(receivedAt.getTime() / 1000)}:${size}`;

export type FolderProgress = {
	name: string;
	role: Role | null;
	total: number;
	copied: number;
	skipped: number;
	failed: number;
};

export type ImportStatus = "copying" | "done" | "failed" | "cancelled";

export type ImportJob = {
	status: ImportStatus;
	host: string;
	username: string;
	startedAt: Date;
	finishedAt: Date | null;
	folders: FolderProgress[];
	/** Why the job failed, when it did. */
	error: string | null;
	/** Why single messages were not copied, a few at most. */
	problems: string[];
};

const MAX_PROBLEMS = 20;

function note(job: ImportJob, problem: string) {
	if (job.problems.length < MAX_PROBLEMS) job.problems.push(problem);
}

/** Splits messages into batches small enough to hold in memory at once. */
function* batches(messages: SourceMessage[]) {
	let batch: SourceMessage[] = [];
	let bytes = 0;
	for (const message of messages) {
		if (
			batch.length &&
			(batch.length >= BATCH_COUNT || bytes + message.size > BATCH_BYTES)
		) {
			yield batch;
			batch = [];
			bytes = 0;
		}
		batch.push(message);
		bytes += message.size;
	}
	if (batch.length) yield batch;
}

async function copyFolder(
	job: ImportJob,
	progress: FolderProgress,
	plan: FolderPlan,
	source: Source,
	target: Target,
	signal: AbortSignal,
) {
	const messages = (await source.messages(plan.source)).filter(
		(message) => !message.flags.has("\\Deleted"),
	);
	progress.total = messages.length;
	if (messages.length === 0) return;
	const mailboxId = await target.mailbox(plan.target);

	// What is already there, counted per key: a second run, or a copy that
	// arrived another way, is skipped once for each copy found.
	let from = Number.POSITIVE_INFINITY;
	let to = Number.NEGATIVE_INFINITY;
	for (const { receivedAt } of messages) {
		from = Math.min(from, receivedAt.getTime());
		to = Math.max(to, receivedAt.getTime());
	}
	const present = new Map<string, number>();
	for (const email of await target.existing(
		mailboxId,
		new Date(from),
		new Date(to),
	)) {
		const key = keyOf(email.receivedAt, email.size);
		present.set(key, (present.get(key) ?? 0) + 1);
	}

	const missing: SourceMessage[] = [];
	for (const message of messages) {
		const key = keyOf(message.receivedAt, message.size);
		const count = present.get(key) ?? 0;
		if (count > 0) {
			present.set(key, count - 1);
			progress.skipped++;
		} else if (message.size > MAX_MESSAGE_BYTES) {
			progress.failed++;
			note(
				job,
				`${progress.name}: a ${Math.round(message.size / 1_000_000)} MB message is over the ${MAX_MESSAGE_BYTES / 1_000_000} MB limit`,
			);
		} else missing.push(message);
	}

	for (const batch of batches(missing)) {
		if (signal.aborted) return;
		const byUid = new Map(batch.map((message) => [message.uid, message]));
		const items: ImportItem[] = [];
		for await (const { uid, raw } of source.download(
			plan.source,
			batch.map((message) => message.uid),
		)) {
			const message = byUid.get(uid);
			if (!message) continue;
			byUid.delete(uid);
			items.push({
				blobId: await target.upload(raw),
				keywords: keywordsOf(message.flags),
				receivedAt: message.receivedAt,
			});
		}
		// Deleted at the source since it was listed.
		progress.total -= byUid.size;
		if (items.length === 0) continue;
		const results = await target.import(mailboxId, items);
		for (const result of results) {
			if (result.ok) progress.copied++;
			else if (!result.full) {
				progress.failed++;
				note(job, `${progress.name}: ${result.reason}`);
			}
		}
		if (results.some((result) => !result.ok && result.full))
			throw new QuotaError();
	}
}

/**
 * Copies every folder. Failures of single messages are counted and the copy
 * goes on; a full mailbox, a lost connection or a cancel ends it.
 */
export async function runImport(
	job: ImportJob,
	source: Source,
	target: Target,
	signal: AbortSignal,
) {
	try {
		const plans = planFolders(await source.folders());
		job.folders = plans.map((plan) => ({
			name: plan.source,
			role: "role" in plan.target ? plan.target.role : null,
			total: 0,
			copied: 0,
			skipped: 0,
			failed: 0,
		}));
		for (const [index, plan] of plans.entries()) {
			const progress = job.folders[index];
			if (signal.aborted || !progress) break;
			await copyFolder(job, progress, plan, source, target, signal);
		}
		job.status = signal.aborted ? "cancelled" : "done";
	} catch (error) {
		if (signal.aborted) job.status = "cancelled";
		else {
			job.status = "failed";
			job.error =
				error instanceof QuotaError
					? error.message
					: "The import stopped before it finished. Run it again: it continues where it stopped.";
			if (!(error instanceof QuotaError))
				// Name and code only: a server's message can echo what it was sent.
				console.error("Mail import failed:", describe(error));
		}
	} finally {
		job.finishedAt = new Date();
		await source.close().catch(() => undefined);
	}
}

/** An error's name and code, for the server log. */
export function describe(error: unknown): string {
	if (!(error instanceof Error)) return typeof error;
	const code = (error as { code?: unknown }).code;
	return typeof code === "string" ? `${error.name} ${code}` : error.name;
}

/** One job per Atto mailbox, by mailbox id. */
const jobs = new Map<string, { job: ImportJob; controller: AbortController }>();

export const importJob = (mailboxId: string) =>
	jobs.get(mailboxId)?.job ?? null;

export const isRunning = (mailboxId: string) =>
	jobs.get(mailboxId)?.job.status === "copying";

/** Starts copying in the background and returns the job to poll. */
export function startImport(
	mailboxId: string,
	about: { host: string; username: string },
	source: Source,
	target: Target,
): ImportJob {
	const job: ImportJob = {
		status: "copying",
		host: about.host,
		username: about.username,
		startedAt: new Date(),
		finishedAt: null,
		folders: [],
		error: null,
		problems: [],
	};
	const controller = new AbortController();
	jobs.set(mailboxId, { job, controller });
	// Closing the connection ends a download that is under way.
	controller.signal.addEventListener("abort", () => {
		source.close().catch(() => undefined);
	});
	void runImport(job, source, target, controller.signal);
	return job;
}

export function cancelImport(mailboxId: string) {
	const entry = jobs.get(mailboxId);
	if (entry?.job.status === "copying") entry.controller.abort();
}

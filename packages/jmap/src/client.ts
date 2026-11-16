/**
 * Minimal JMAP client (RFC 8620) for talking to Stalwart.
 *
 * The server advertises absolute URLs for its public hostname in the session
 * object. We always talk to the configured base URL instead, so the app can
 * reach Stalwart over a private network or localhost.
 */

export const CAP = {
	core: "urn:ietf:params:jmap:core",
	mail: "urn:ietf:params:jmap:mail",
	submission: "urn:ietf:params:jmap:submission",
	stalwart: "urn:stalwart:jmap",
} as const;

export type Invocation = [
	name: string,
	args: Record<string, unknown>,
	callId: string,
];

export type JmapConfig = {
	baseUrl: string;
	username: string;
	password: string;
};

export type JmapSession = {
	username: string;
	/** Primary account id for mail. */
	accountId: string;
	/** Primary account id for Stalwart management objects, when permitted. */
	adminAccountId: string | null;
};

export class JmapError extends Error {
	readonly type: string;
	readonly status: number;

	constructor(type: string, message: string, status = 500) {
		super(message);
		this.name = "JmapError";
		this.type = type;
		this.status = status;
	}
}

const SESSION_TTL_MS = 5 * 60 * 1000;
const sessionCache = new Map<string, { at: number; session: JmapSession }>();

export class JmapClient {
	readonly baseUrl: string;
	private readonly username: string;
	private readonly authorization: string;

	constructor(config: JmapConfig) {
		this.baseUrl = config.baseUrl.replace(/\/+$/, "");
		this.username = config.username;
		this.authorization = `Basic ${Buffer.from(`${config.username}:${config.password}`).toString("base64")}`;
	}

	private async fetch(path: string, init: RequestInit = {}): Promise<Response> {
		let response: Response;
		try {
			response = await fetch(`${this.baseUrl}${path}`, {
				...init,
				headers: { authorization: this.authorization, ...init.headers },
				cache: "no-store",
			});
		} catch {
			throw new JmapError(
				"unreachable",
				`Mail server is unreachable at ${this.baseUrl}`,
				503,
			);
		}
		if (response.status === 401) {
			sessionCache.delete(this.cacheKey);
			throw new JmapError(
				"unauthorized",
				"Mail server rejected the credentials",
				401,
			);
		}
		return response;
	}

	private get cacheKey() {
		return `${this.baseUrl}|${this.username}|${this.authorization}`;
	}

	async session(): Promise<JmapSession> {
		const cached = sessionCache.get(this.cacheKey);
		if (cached && Date.now() - cached.at < SESSION_TTL_MS)
			return cached.session;

		const response = await this.fetch("/jmap/session");
		if (!response.ok) {
			throw new JmapError(
				"session",
				`Could not open a mail session (${response.status})`,
			);
		}
		const body = (await response.json()) as {
			username: string;
			primaryAccounts: Record<string, string>;
		};
		const accountId = body.primaryAccounts[CAP.mail];
		if (!accountId)
			throw new JmapError("session", "Account has no mail access");
		const session: JmapSession = {
			username: body.username,
			accountId,
			adminAccountId: body.primaryAccounts[CAP.stalwart] ?? null,
		};
		sessionCache.set(this.cacheKey, { at: Date.now(), session });
		return session;
	}

	/** Runs a batch of method calls and returns the responses keyed by call id. */
	async request(
		calls: Invocation[],
		using: string[] = [CAP.core, CAP.mail, CAP.submission],
	): Promise<Map<string, Record<string, any>>> {
		const response = await this.fetch("/jmap/", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ using, methodCalls: calls }),
		});
		if (!response.ok) {
			const detail = await response.text().catch(() => "");
			throw new JmapError(
				"request",
				`Mail server error ${response.status}: ${detail.slice(0, 300)}`,
			);
		}
		const body = (await response.json()) as { methodResponses: Invocation[] };
		const results = new Map<string, Record<string, any>>();
		let failure: JmapError | null = null;
		for (const [name, args, callId] of body.methodResponses) {
			if (name === "error") {
				const type = String(args.type ?? "serverFail");
				failure ??= new JmapError(type, String(args.description ?? type), 400);
				continue;
			}
			// Keep the first response for a call id (implicit calls may follow it).
			if (!results.has(callId)) results.set(callId, args);
		}
		if (failure) {
			// A failed call is often the consequence of an earlier rejected object
			// (e.g. a submission referencing a draft that was not created).
			for (const result of results.values()) assertSet(result, "Mail server");
			throw failure;
		}
		return results;
	}

	async upload(data: Blob, type: string) {
		const { accountId } = await this.session();
		const response = await this.fetch(`/jmap/upload/${accountId}/`, {
			method: "POST",
			headers: { "content-type": type || "application/octet-stream" },
			body: data,
		});
		if (!response.ok) {
			throw new JmapError(
				"upload",
				`Upload failed (${response.status})`,
				response.status,
			);
		}
		return (await response.json()) as {
			blobId: string;
			type: string;
			size: number;
		};
	}

	async download(
		blobId: string,
		name: string,
		type: string,
	): Promise<Response> {
		const { accountId } = await this.session();
		const path = `/jmap/download/${accountId}/${encodeURIComponent(blobId)}/${encodeURIComponent(name)}?accept=${encodeURIComponent(type)}`;
		const response = await this.fetch(path);
		if (!response.ok) {
			throw new JmapError(
				"download",
				`Download failed (${response.status})`,
				response.status,
			);
		}
		return response;
	}
}

/** Throws a readable error when a /set call reports per-object failures. */
export function assertSet(
	result: Record<string, any> | undefined,
	label: string,
) {
	if (!result)
		throw new JmapError("serverFail", `${label}: no response from mail server`);
	for (const key of ["notCreated", "notUpdated", "notDestroyed"] as const) {
		const failures = result[key] as Record<
			string,
			{ type?: string; description?: string }
		> | null;
		if (failures && Object.keys(failures).length > 0) {
			const first = Object.values(failures)[0] as
				| { type?: string; description?: string; properties?: string[] }
				| undefined;
			if (first?.type === "primaryKeyViolation") {
				throw new JmapError(
					first.type,
					`${label}: that name is already in use`,
					409,
				);
			}
			const fields = first?.properties?.length
				? ` (${first.properties.join(", ")})`
				: "";
			throw new JmapError(
				first?.type ?? "invalid",
				`${label}: ${first?.description ?? first?.type ?? "rejected by mail server"}${fields}`,
				400,
			);
		}
	}
}

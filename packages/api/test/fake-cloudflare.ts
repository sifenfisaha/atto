/**
 * A stand-in for the part of Cloudflare's API that Atto's automatic DNS setup
 * calls, with Cloudflare's response envelope, paging and errors. Tests start
 * it with `startFakeCloudflare()`. For a walk through the app, run it alone:
 *
 *   bun packages/api/test/fake-cloudflare.ts --port 8791 --zone seefun.dev \
 *     --seed email-routing --name cfk-walk.seefun.dev
 *
 * and start the web app with CLOUDFLARE_API_URL=http://127.0.0.1:8791/client/v4.
 * It prints the tokens to paste. `--seed` is google, email-routing or empty
 * (the default); `--name` is where the seed's records go (the zone by default).
 * State lives in memory and is gone when it stops.
 *
 * Endpoints: GET /user/tokens/verify; GET /zones; GET and POST
 * /zones/:id/dns_records; DELETE /zones/:id/dns_records/:id; GET
 * /zones/:id/email/routing; DELETE /zones/:id/email/routing/dns.
 */

/** Tokens the stand-in knows, each 30-80 characters as Cloudflare's are. */
export const TOKENS = {
	/** Edits DNS and zone settings (Email Routing) in every zone. */
	full: "fake-cf-full-access-00000000000000000000",
	/** Edits DNS in every zone, but cannot turn Email Routing off. */
	dnsOnly: "fake-cf-dns-only-000000000000000000000000",
	/** Reads DNS in every zone. */
	dnsRead: "fake-cf-dns-read-000000000000000000000000",
	/** A working token with no zones. */
	noZone: "fake-cf-no-zone-0000000000000000000000000",
	/** Not a token Cloudflare issued. */
	invalid: "fake-cf-invalid-0000000000000000000000000",
} as const;

type Grant = { dns: "edit" | "read" | null; zoneSettings: boolean };

const GRANTS = new Map<string, Grant>([
	[TOKENS.full, { dns: "edit", zoneSettings: true }],
	[TOKENS.dnsOnly, { dns: "edit", zoneSettings: false }],
	[TOKENS.dnsRead, { dns: "read", zoneSettings: false }],
	[TOKENS.noZone, { dns: null, zoneSettings: false }],
]);

export type Seed = "google" | "email-routing" | "empty";

export type FakeRecord = {
	id: string;
	type: string;
	name: string;
	content: string;
	priority?: number;
	proxied: boolean;
	ttl: number;
	comment: string | null;
	meta: { read_only?: boolean; email_routing?: boolean };
};

export type FakeZone = {
	id: string;
	name: string;
	status: "active";
	emailRouting: boolean;
	records: FakeRecord[];
};

export type FakeCloudflare = {
	/** The API base, like https://api.cloudflare.com/client/v4. */
	url: string;
	/** Every request in order, without the token. */
	requests: { method: string; path: string }[];
	addZone(name: string, seed?: Seed, domainName?: string): FakeZone;
	zone(name: string): FakeZone;
	stop(): void;
};

const hex = () => crypto.randomUUID().replaceAll("-", "");

function record(
	name: string,
	type: string,
	content: string,
	extra: Partial<FakeRecord> = {},
): FakeRecord {
	return {
		id: hex(),
		type,
		name,
		content,
		proxied: false,
		ttl: 1,
		comment: null,
		meta: {},
		...extra,
	};
}

/** Records a seeded zone starts with at `name`, besides a website Atto must leave alone. */
export function seedRecords(seed: Seed, name: string): FakeRecord[] {
	const website = [
		record(name, "A", "192.0.2.10", { proxied: true }),
		record(`www.${name}`, "CNAME", name, { proxied: true }),
	];
	const routing = { meta: { read_only: true, email_routing: true } };
	switch (seed) {
		case "empty":
			return [];
		case "google":
			return [
				...website,
				...(
					[
						["aspmx.l.google.com", 1],
						["alt1.aspmx.l.google.com", 5],
						["alt2.aspmx.l.google.com", 5],
						["alt3.aspmx.l.google.com", 10],
						["alt4.aspmx.l.google.com", 10],
					] as const
				).map(([host, priority]) => record(name, "MX", host, { priority })),
				record(name, "TXT", '"v=spf1 include:_spf.google.com ~all"'),
				record(name, "TXT", '"google-site-verification=fake-verification-1"'),
				record(
					`_dmarc.${name}`,
					"TXT",
					`"v=DMARC1; p=none; rua=mailto:dmarc@${name}"`,
				),
			];
		case "email-routing":
			return [
				...website,
				...(
					[
						["route1.mx.cloudflare.net", 40],
						["route2.mx.cloudflare.net", 14],
						["route3.mx.cloudflare.net", 63],
					] as const
				).map(([host, priority]) =>
					record(name, "MX", host, { priority, ...routing }),
				),
				record(name, "TXT", '"v=spf1 include:_spf.mx.cloudflare.net ~all"', {
					...routing,
				}),
				record(
					`cf2024-1._domainkey.${name}`,
					"TXT",
					'"v=DKIM1; h=sha256; k=rsa; p=MIIBIjANfakeRoutingKey"',
					{ ...routing },
				),
			];
	}
}

const envelope = (result: unknown, resultInfo?: object) =>
	Response.json({
		success: true,
		errors: [],
		messages: [],
		result,
		...(resultInfo && { result_info: resultInfo }),
	});

const failure = (status: number, code: number, message: string) =>
	Response.json(
		{ success: false, errors: [{ code, message }], messages: [], result: null },
		{ status },
	);

const FORBIDDEN = () => failure(403, 10000, "Authentication error");

/** One page of `items`, with Cloudflare's offset paging. */
function paged(url: URL, items: unknown[], defaultSize: number, max: number) {
	const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
	const perPage = Math.min(
		max,
		Math.max(1, Number(url.searchParams.get("per_page") ?? defaultSize)),
	);
	const slice = items.slice((page - 1) * perPage, page * perPage);
	return envelope(slice, {
		page,
		per_page: perPage,
		count: slice.length,
		total_count: items.length,
		total_pages: Math.max(1, Math.ceil(items.length / perPage)),
	});
}

const inZone = (name: string, zone: string) =>
	name === zone || name.endsWith(`.${zone}`);

/**
 * Starts the stand-in on 127.0.0.1. `maxPerPage` caps every page, so tests
 * can make Cloudflare's paging show up with a handful of records.
 */
export function startFakeCloudflare(
	options: { port?: number; maxPerPage?: number } = {},
): FakeCloudflare {
	const zones: FakeZone[] = [];
	const requests: FakeCloudflare["requests"] = [];
	const cap = (documented: number) =>
		Math.min(documented, options.maxPerPage ?? documented);

	async function handle(
		request: Request,
		grant: Grant | undefined,
	): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname.replace(/^\/client\/v4/, "");
		const method = request.method;

		if (method === "GET" && path === "/user/tokens/verify") {
			if (!grant) return failure(401, 1000, "Invalid API Token");
			return envelope({ id: hex(), status: "active" });
		}
		if (!grant) return FORBIDDEN();

		const visible = grant.dns || grant.zoneSettings ? zones : [];
		if (method === "GET" && path === "/zones") {
			const name = url.searchParams.get("name");
			const status = url.searchParams.get("status");
			const found = visible
				.filter(
					(zone) =>
						(!name || zone.name === name) &&
						(!status || zone.status === status),
				)
				.sort((a, b) => a.name.localeCompare(b.name))
				.map(({ id, name, status }) => ({ id, name, status }));
			return paged(url, found, 20, cap(50));
		}

		const match = path.match(
			/^\/zones\/([^/]+)(\/dns_records(?:\/([^/]+))?|\/email\/routing(\/dns)?)$/,
		);
		const zone = visible.find((candidate) => candidate.id === match?.[1]);
		if (!match || !zone) return failure(404, 7003, `No route for ${path}`);
		const [, , resource, recordId, routingDns] = match;

		if (resource?.startsWith("/email/routing")) {
			if (!grant.zoneSettings) return FORBIDDEN();
			const settings = () => ({
				id: zone.id,
				name: zone.name,
				enabled: zone.emailRouting,
				status: zone.emailRouting ? "ready" : "unconfigured",
			});
			if (method === "GET" && !routingDns) return envelope(settings());
			if (method === "DELETE" && routingDns) {
				zone.records = zone.records.filter((r) => !r.meta.email_routing);
				zone.emailRouting = false;
				return envelope(settings());
			}
			return failure(405, 10405, "Method not allowed");
		}

		if (!grant.dns) return FORBIDDEN();
		if (method === "GET" && !recordId)
			return paged(url, zone.records, 100, cap(5_000_000));
		if (grant.dns !== "edit") return FORBIDDEN();

		if (method === "POST" && !recordId) return create(zone, request);
		if (method === "DELETE" && recordId) {
			const target = zone.records.find((r) => r.id === recordId);
			if (!target) return failure(404, 81044, "Record does not exist.");
			if (target.meta.read_only)
				return failure(
					400,
					1046,
					"This record is managed by Email Routing.  Disable Email Routing to modify/remove this record.",
				);
			zone.records = zone.records.filter((r) => r !== target);
			return envelope({ id: recordId });
		}
		return failure(405, 10405, "Method not allowed");
	}

	async function create(zone: FakeZone, request: Request): Promise<Response> {
		const body = (await request.json()) as Partial<FakeRecord>;
		const { type, name, content } = body;
		if (!type || !name || content === undefined)
			return failure(400, 1004, "DNS Validation Error");
		if (!inZone(name, zone.name))
			return failure(400, 1004, `${name} is not in the zone ${zone.name}`);
		if (type === "MX" && body.priority === undefined)
			return failure(400, 1004, "MX records need a priority");
		const atName = zone.records.filter((r) => r.name === name);
		if (
			atName.some(
				(r) =>
					r.type === type &&
					r.content === content &&
					r.priority === body.priority,
			)
		)
			return failure(400, 81058, "An identical record already exists.");
		if (atName.some((r) => r.type === "CNAME" || type === "CNAME"))
			return failure(
				400,
				81053,
				"An A, AAAA, or CNAME record with that host already exists.",
			);
		const created = record(name, type, content, {
			priority: body.priority,
			proxied: body.proxied ?? false,
			ttl: body.ttl ?? 1,
			comment: body.comment ?? null,
		});
		zone.records.push(created);
		return envelope(created);
	}

	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: options.port ?? 0,
		fetch(request) {
			const url = new URL(request.url);
			requests.push({
				method: request.method,
				path: url.pathname + url.search,
			});
			const token = request.headers
				.get("authorization")
				?.match(/^Bearer (.+)$/)?.[1];
			return handle(request, token ? GRANTS.get(token) : undefined);
		},
	});

	return {
		url: `http://127.0.0.1:${server.port}/client/v4`,
		requests,
		addZone(name, seed = "empty", domainName = name) {
			const zone: FakeZone = {
				id: hex(),
				name,
				status: "active",
				emailRouting: seed === "email-routing",
				records: seedRecords(seed, domainName),
			};
			zones.push(zone);
			return zone;
		},
		zone(name) {
			const zone = zones.find((z) => z.name === name);
			if (!zone) throw new Error(`No zone ${name}`);
			return zone;
		},
		stop: () => server.stop(true),
	};
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const arg = (flag: string) => {
		const at = args.indexOf(flag);
		return at === -1 ? undefined : args[at + 1];
	};
	const zoneName = arg("--zone") ?? "seefun.dev";
	const seed = (arg("--seed") ?? "empty") as Seed;
	if (!["google", "email-routing", "empty"].includes(seed))
		throw new Error(`Unknown seed ${seed}: use google, email-routing or empty`);
	const fake = startFakeCloudflare({ port: Number(arg("--port") ?? 8791) });
	fake.addZone(zoneName, seed, arg("--name") ?? zoneName);
	console.log(`Stand-in Cloudflare at ${fake.url}`);
	console.log(`Zone ${zoneName}, seeded ${seed}`);
	for (const [name, token] of Object.entries(TOKENS))
		console.log(`  ${name.padEnd(8)} ${token}`);
	const stop = () => {
		fake.stop();
		process.exit(0);
	};
	process.on("SIGINT", stop);
	process.on("SIGTERM", stop);
}

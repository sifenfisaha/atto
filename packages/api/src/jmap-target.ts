import { assertSet, type JmapClient, JmapError } from "@mail/jmap/client";

import type { ImportResult, Role, Target } from "./mail-import";

/** Names for a role mailbox the account does not have yet. */
const ROLE_NAMES: Record<Role, string> = {
	inbox: "Inbox",
	sent: "Sent Items",
	drafts: "Drafts",
	trash: "Deleted Items",
	junk: "Junk Mail",
	archive: "Archive",
};

const PAGE = 500;

type Box = {
	id: string;
	name: string;
	role: string | null;
	parentId: string | null;
};

/** Writes imported mail into an Atto mailbox over JMAP. */
export function jmapTarget(client: JmapClient): Target {
	let boxes: Box[] | null = null;

	async function list(): Promise<Box[]> {
		if (boxes) return boxes;
		const { accountId } = await client.session();
		const result = await client.request([
			[
				"Mailbox/get",
				{ accountId, ids: null, properties: ["name", "role", "parentId"] },
				"m",
			],
		]);
		boxes = ((result.get("m")?.list ?? []) as Box[]).map((box) => ({
			id: box.id,
			name: box.name,
			role: box.role ?? null,
			parentId: box.parentId ?? null,
		}));
		return boxes;
	}

	async function create(
		name: string,
		parentId: string | null,
		role: Role | null,
	) {
		const { accountId } = await client.session();
		const result = await client.request([
			[
				"Mailbox/set",
				{ accountId, create: { f: { name, parentId, role } } },
				"c",
			],
		]);
		assertSet(result.get("c"), "Create folder");
		const id = result.get("c")?.created?.f?.id as string;
		(await list()).push({ id, name, role, parentId });
		return id;
	}

	return {
		async mailbox(target) {
			const all = await list();
			if ("role" in target) {
				return (
					all.find((box) => box.role === target.role)?.id ??
					(await create(ROLE_NAMES[target.role], null, target.role))
				);
			}
			let parentId: string | null = null;
			for (const name of target.path) {
				const found = all.find(
					(box) => box.parentId === parentId && box.name === name,
				);
				parentId = found?.id ?? (await create(name, parentId, null));
			}
			if (!parentId) throw new JmapError("invalid", "Folder has no name");
			return parentId;
		},

		async existing(mailboxId, from, to) {
			const { accountId } = await client.session();
			const found: { receivedAt: Date; size: number }[] = [];
			const filter = {
				operator: "AND",
				conditions: [
					{ inMailbox: mailboxId },
					{
						after: new Date(
							Math.floor(from.getTime() / 1000) * 1000,
						).toISOString(),
					},
					{
						before: new Date(
							(Math.floor(to.getTime() / 1000) + 1) * 1000,
						).toISOString(),
					},
				],
			};
			for (let position = 0; ; position += PAGE) {
				const result = await client.request([
					["Email/query", { accountId, filter, position, limit: PAGE }, "q"],
					[
						"Email/get",
						{
							accountId,
							"#ids": { resultOf: "q", name: "Email/query", path: "/ids" },
							properties: ["receivedAt", "size"],
						},
						"g",
					],
				]);
				const page = (result.get("g")?.list ?? []) as {
					receivedAt: string;
					size: number;
				}[];
				for (const email of page)
					found.push({
						receivedAt: new Date(email.receivedAt),
						size: email.size,
					});
				if ((result.get("q")?.ids?.length ?? 0) < PAGE) return found;
			}
		},

		async upload(raw) {
			return (await client.upload(new Blob([raw]), "message/rfc822")).blobId;
		},

		async import(mailboxId, items) {
			const { accountId } = await client.session();
			const emails = Object.fromEntries(
				items.map((item, index) => [
					String(index),
					{
						blobId: item.blobId,
						mailboxIds: { [mailboxId]: true },
						keywords: item.keywords,
						receivedAt: item.receivedAt.toISOString().replace(/\.\d{3}Z$/, "Z"),
					},
				]),
			);
			const result = (
				await client.request([["Email/import", { accountId, emails }, "i"]])
			).get("i");
			const failed = (result?.notCreated ?? {}) as Record<
				string,
				{ type?: string; description?: string }
			>;
			return items.map((_, index): ImportResult => {
				const failure = failed[String(index)];
				if (!failure) return { ok: true };
				return {
					ok: false,
					full: failure.type === "overQuota",
					reason:
						failure.description ?? failure.type ?? "refused by the mail server",
				};
			});
		},
	};
}

import { assertRate } from "@mail/api/limits";
import { type PictureTarget, setPicture } from "@mail/api/pictures";
import { deleteObjectByUrl, putObject, sniffPicture } from "@mail/api/storage";
import type { NextRequest } from "next/server";

import { auth, db, storageConfig } from "../../../services";

/** Pictures are resized in the browser first, so anything larger is not ours. */
const MAX_BYTES = 1024 * 1024;

function targetFrom(request: NextRequest): PictureTarget | null {
	const kind = request.nextUrl.searchParams.get("target");
	if (kind === "user") return { kind };
	const id = request.nextUrl.searchParams.get("id");
	return kind === "address" && id ? { kind, id } : null;
}

async function prepare(request: NextRequest) {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user)
		return { error: new Response("Unauthorized", { status: 401 }) };
	if (!storageConfig) {
		return {
			error: new Response("Picture uploads are not set up on this server", {
				status: 503,
			}),
		};
	}
	const target = targetFrom(request);
	if (!target)
		return { error: new Response("Unknown picture target", { status: 400 }) };
	return { userId: session.user.id, target, storage: storageConfig };
}

function notFound(error: unknown) {
	if ((error as { code?: string }).code === "NOT_FOUND") {
		return new Response("Address not found", { status: 404 });
	}
	// Anything else is a real failure (storage or database); record why.
	console.error("Profile picture request failed:", error);
	return null;
}

/** Stores a profile picture for the account or one of its addresses. */
export async function POST(request: NextRequest) {
	const ready = await prepare(request);
	if ("error" in ready) return ready.error;

	try {
		assertRate(`picture:${ready.userId}`, 20, 10 * 60 * 1000);
	} catch {
		return new Response("Too many uploads. Try again in a few minutes.", {
			status: 429,
		});
	}

	const bytes = new Uint8Array(await request.arrayBuffer());
	if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
		return new Response("The picture is too large", { status: 413 });
	}
	// Trust the bytes, not the declared type: only real images are stored.
	const picture = sniffPicture(bytes);
	if (!picture)
		return new Response("That file is not a PNG, JPEG or WebP image", {
			status: 415,
		});

	try {
		// Check access before storing anything.
		if (ready.target.kind === "address") {
			const { findMailbox } = await import("@mail/api/mail");
			await findMailbox(db, ready.userId, ready.target.id);
		}
		const url = await putObject(
			ready.storage,
			`avatars/${crypto.randomUUID()}.${picture.extension}`,
			bytes,
			picture.type,
		);
		const previous = await setPicture(db, ready.userId, ready.target, url);
		await deleteObjectByUrl(ready.storage, previous);
		return Response.json({ url });
	} catch (error) {
		return (
			notFound(error) ??
			new Response("The picture could not be saved", { status: 502 })
		);
	}
}

/** Removes the picture, going back to initials. */
export async function DELETE(request: NextRequest) {
	const ready = await prepare(request);
	if ("error" in ready) return ready.error;
	try {
		const previous = await setPicture(db, ready.userId, ready.target, null);
		await deleteObjectByUrl(ready.storage, previous);
		return Response.json({ url: null });
	} catch (error) {
		return (
			notFound(error) ??
			new Response("The picture could not be removed", { status: 502 })
		);
	}
}

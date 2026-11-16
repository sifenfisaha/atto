import { mailClient } from "@mail/api/mail";
import { JmapError } from "@mail/jmap/client";
import type { NextRequest } from "next/server";

import { mailConfig } from "../../../../../../context";
import { auth, db } from "../../../../../../services";

/** Types that are safe to display in the app's own origin. */
const INLINE = /^image\/(png|jpe?g|gif|webp|avif|bmp)$/i;

/** Streams an attachment or inline image from the mail server. */
export async function GET(
	request: NextRequest,
	{
		params,
	}: { params: Promise<{ mailboxId: string; blobId: string; name: string }> },
) {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user) return new Response("Unauthorized", { status: 401 });

	const { mailboxId, blobId, name } = await params;
	const type =
		request.nextUrl.searchParams.get("type") || "application/octet-stream";
	const download =
		request.nextUrl.searchParams.has("download") || !INLINE.test(type);

	try {
		const client = await mailClient(
			{ db, mail: mailConfig },
			session.user.id,
			mailboxId,
		);
		const upstream = await client.download(blobId, name, type);
		const headers = new Headers({
			// Anything that is not a plain image is served as an opaque download,
			// so an attachment can never run as a page on this origin.
			"content-type": download ? "application/octet-stream" : type,
			"content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(name)}`,
			"x-content-type-options": "nosniff",
			"content-security-policy": "default-src 'none'; sandbox",
			"cache-control": "private, max-age=3600",
		});
		const length = upstream.headers.get("content-length");
		if (length) headers.set("content-length", length);
		return new Response(upstream.body, { headers });
	} catch (error) {
		const status = error instanceof JmapError ? error.status : 404;
		return new Response("Not found", { status: status === 401 ? 502 : status });
	}
}

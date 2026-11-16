import { mailClient } from "@mail/api/mail";
import { JmapError } from "@mail/jmap/client";
import type { NextRequest } from "next/server";

import { mailConfig } from "../../../../context";
import { auth, db } from "../../../../services";

const MAX_BYTES = 25 * 1024 * 1024;

/** Stores an attachment on the mail server and returns its blob id. */
export async function POST(
	request: NextRequest,
	{ params }: { params: Promise<{ mailboxId: string }> },
) {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user) return new Response("Unauthorized", { status: 401 });

	const { mailboxId } = await params;
	const data = await request.blob();
	if (data.size > MAX_BYTES)
		return new Response("Attachments can be up to 25 MB", { status: 413 });

	try {
		const client = await mailClient(
			{ db, mail: mailConfig },
			session.user.id,
			mailboxId,
		);
		const type =
			request.headers.get("content-type") || "application/octet-stream";
		const { blobId, size } = await client.upload(data, type);
		return Response.json({ blobId, size, type });
	} catch (error) {
		const status = error instanceof JmapError ? error.status : 404;
		return new Response(
			error instanceof Error ? error.message : "Upload failed",
			{ status },
		);
	}
}

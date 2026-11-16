import type { Context as ApiContext } from "@mail/api/context";
import type { NextRequest } from "next/server";

import { auth, db, mailConfig } from "./services";

export { mailConfig };

export async function createContext(req: NextRequest): Promise<ApiContext> {
	const session = await auth.api.getSession({
		headers: req.headers,
	});
	return {
		db,
		session,
		mail: mailConfig,
		// Caddy puts the real client address first in this header.
		ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
	};
}

export type Context = Awaited<ReturnType<typeof createContext>>;

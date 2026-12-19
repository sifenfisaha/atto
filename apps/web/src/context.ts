import type { Context as ApiContext } from "@mail/api/context";
import type { NextRequest } from "next/server";

import { auth, db, mailConfig } from "./services";

export { mailConfig };

export async function createContext(req: NextRequest): Promise<ApiContext> {
	const session = await auth.api.getSession({
		headers: req.headers,
	});
	return { db, session, mail: mailConfig };
}

export type Context = Awaited<ReturnType<typeof createContext>>;

import {
	type Context as ApiContext,
	createMailConfig,
} from "@mail/api/context";
import type { NextRequest } from "next/server";

import { ENV } from "./env.server";
import { auth, db } from "./services";

export const mailConfig = createMailConfig(ENV);

export async function createContext(req: NextRequest): Promise<ApiContext> {
	const session = await auth.api.getSession({
		headers: req.headers,
	});
	return {
		db,
		session,
		mail: mailConfig,
	};
}

export type Context = Awaited<ReturnType<typeof createContext>>;

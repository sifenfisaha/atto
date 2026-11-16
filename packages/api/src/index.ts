import { JmapError } from "@mail/jmap/client";
import { ORPCError, os } from "@orpc/server";

import type { Context } from "./context";

export const o = os.$context<Context>();

/** Turns mail server failures into errors the client can show. */
const mailErrors = o.middleware(async ({ next }) => {
	try {
		return await next();
	} catch (error) {
		if (error instanceof JmapError) {
			const code =
				error.status === 503
					? "SERVICE_UNAVAILABLE"
					: error.status === 403
						? "FORBIDDEN"
						: error.status === 409
							? "CONFLICT"
							: error.status === 401
								? "BAD_GATEWAY"
								: "BAD_REQUEST";
			throw new ORPCError(code, { message: error.message });
		}
		throw error;
	}
});

export const publicProcedure = o.use(mailErrors);

const requireAuth = o.middleware(async ({ context, next }) => {
	if (!context.session?.user) {
		throw new ORPCError("UNAUTHORIZED");
	}
	return next({
		context: {
			session: context.session,
		},
	});
});

export const protectedProcedure = publicProcedure.use(requireAuth);

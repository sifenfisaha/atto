import {
	platformAdmin,
	workspace,
	workspaceMember,
} from "@mail/db/schema/workspace";
import { JmapError } from "@mail/jmap/client";
import { ORPCError, os, ValidationError } from "@orpc/server";
import { asc, eq } from "drizzle-orm";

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

/**
 * Resolves the caller's workspace. Everything a customer can see or change
 * goes through this, so one workspace can never reach another's data.
 */
export const workspaceProcedure = protectedProcedure.use(
	async ({ context, next }) => {
		const [membership] = await context.db
			.select({
				id: workspace.id,
				name: workspace.name,
				plan: workspace.plan,
				status: workspace.status,
				createdAt: workspace.createdAt,
				role: workspaceMember.role,
			})
			.from(workspaceMember)
			.innerJoin(workspace, eq(workspace.id, workspaceMember.workspaceId))
			.where(eq(workspaceMember.userId, context.session.user.id))
			.orderBy(asc(workspaceMember.createdAt))
			.limit(1);
		if (!membership) {
			throw new ORPCError("FORBIDDEN", {
				message: "This account is not part of a workspace",
			});
		}
		return next({ context: { workspace: membership } });
	},
);

export async function isPlatformAdmin(db: Context["db"], userId: string) {
	const [row] = await db
		.select({ userId: platformAdmin.userId })
		.from(platformAdmin)
		.where(eq(platformAdmin.userId, userId))
		.limit(1);
	return Boolean(row);
}

/** For operating the service itself: invites and the waitlist. */
export const adminProcedure = protectedProcedure.use(
	async ({ context, next }) => {
		if (!(await isPlatformAdmin(context.db, context.session.user.id))) {
			throw new ORPCError("FORBIDDEN", {
				message: "Only the service operator can do this",
			});
		}
		return next();
	},
);

/**
 * Logs a failed call. A call whose input was refused is logged without the
 * input, which oRPC keeps on the error: the mail import form's holds a
 * password.
 */
export function logError(error: unknown) {
	if (error instanceof ORPCError && error.cause instanceof ValidationError) {
		const issues = error.cause.issues.map(
			(issue) =>
				`${(issue.path ?? []).map((part) => (typeof part === "object" ? part.key : part)).join(".")}: ${issue.message}`,
		);
		console.error(`${error.message}: ${issues.join("; ")}`);
		return;
	}
	console.error(error);
}

import { user } from "@mail/db/schema/auth";
import { mailbox } from "@mail/db/schema/mail";
import { domain, invite, waitlist, workspace } from "@mail/db/schema/workspace";
import { ORPCError } from "@orpc/server";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import {
	adminProcedure,
	isPlatformAdmin,
	publicProcedure,
	workspaceProcedure,
} from "../index";
import { planFor } from "../plans";

const token = () => {
	const bytes = crypto.getRandomValues(new Uint8Array(24));
	return Buffer.from(bytes).toString("base64url");
};

export const setupRouter = {
	/** Whether anyone has signed up yet. The first account sets the service up. */
	status: publicProcedure.handler(async ({ context }) => {
		const [row] = await context.db.select({ value: count() }).from(user);
		return { hasOwner: (row?.value ?? 0) > 0 };
	}),
};

export const workspaceRouter = {
	/** The caller's workspace, its plan limits and how much of them is used. */
	current: workspaceProcedure.handler(async ({ context }) => {
		const plan = planFor(context.workspace.plan);
		const [[domains], [addresses], admin] = await Promise.all([
			context.db
				.select({ value: count() })
				.from(domain)
				.where(eq(domain.workspaceId, context.workspace.id)),
			context.db
				.select({ value: count() })
				.from(mailbox)
				.where(eq(mailbox.workspaceId, context.workspace.id)),
			isPlatformAdmin(context.db, context.session.user.id),
		]);
		return {
			id: context.workspace.id,
			name: context.workspace.name,
			role: context.workspace.role,
			plan: { ...plan, name: context.workspace.plan },
			usage: { domains: domains?.value ?? 0, addresses: addresses?.value ?? 0 },
			isOperator: admin,
		};
	}),

	rename: workspaceProcedure
		.input(z.object({ name: z.string().trim().min(1).max(60) }))
		.handler(async ({ context, input }) => {
			if (context.workspace.role === "member") {
				throw new ORPCError("FORBIDDEN", {
					message: "Only workspace admins can rename it",
				});
			}
			await context.db
				.update(workspace)
				.set({ name: input.name })
				.where(eq(workspace.id, context.workspace.id));
		}),
};

/** Public: asking for access and opening an invite link. */
export const accessRouter = {
	request: publicProcedure
		.input(
			z.object({
				email: z.email().max(254),
				name: z.string().trim().max(80).optional(),
				domain: z.string().trim().max(253).optional(),
				/** Hidden field real people leave empty. */
				website: z.string().max(200).optional(),
			}),
		)
		.handler(async ({ context, input }) => {
			// Quietly accept and drop automated submissions.
			if (input.website) return { ok: true };
			const [total] = await context.db
				.select({ value: count() })
				.from(waitlist);
			if ((total?.value ?? 0) >= 10_000) {
				throw new ORPCError("TOO_MANY_REQUESTS", {
					message: "The waitlist is full for now",
				});
			}
			await context.db
				.insert(waitlist)
				.values({
					id: crypto.randomUUID(),
					email: input.email.toLowerCase(),
					name: input.name || null,
					domain: input.domain?.toLowerCase() || null,
				})
				.onConflictDoNothing();
			return { ok: true };
		}),

	invite: publicProcedure
		.input(z.object({ token: z.string().max(100) }))
		.handler(async ({ context, input }) => {
			const [row] = await context.db
				.select({ email: invite.email })
				.from(invite)
				.where(and(eq(invite.token, input.token), isNull(invite.usedAt)))
				.limit(1);
			return row
				? { valid: true as const, email: row.email }
				: { valid: false as const, email: null };
		}),
};

/** Operating the service: who gets in. */
export const adminRouter = {
	overview: adminProcedure.handler(async ({ context }) => {
		const [[workspaces], [addresses], [domains], [waiting]] = await Promise.all(
			[
				context.db.select({ value: count() }).from(workspace),
				context.db.select({ value: count() }).from(mailbox),
				context.db.select({ value: count() }).from(domain),
				context.db
					.select({ value: count() })
					.from(waitlist)
					.where(isNull(waitlist.invitedAt)),
			],
		);
		return {
			workspaces: workspaces?.value ?? 0,
			addresses: addresses?.value ?? 0,
			domains: domains?.value ?? 0,
			waiting: waiting?.value ?? 0,
		};
	}),

	invites: adminProcedure.handler(async ({ context }) =>
		context.db.select().from(invite).orderBy(desc(invite.createdAt)).limit(500),
	),

	waitlist: adminProcedure.handler(async ({ context }) =>
		context.db
			.select()
			.from(waitlist)
			.orderBy(desc(waitlist.createdAt))
			.limit(500),
	),

	createInvite: adminProcedure
		.input(
			z.object({
				email: z.email().max(254),
				note: z.string().trim().max(200).optional(),
			}),
		)
		.handler(async ({ context, input }) => {
			const email = input.email.toLowerCase();
			const [existing] = await context.db
				.select({ id: user.id })
				.from(user)
				.where(eq(user.email, email))
				.limit(1);
			if (existing)
				throw new ORPCError("CONFLICT", {
					message: `${email} already has an account`,
				});

			const value = token();
			await context.db.insert(invite).values({
				id: crypto.randomUUID(),
				token: value,
				email,
				note: input.note || null,
				createdBy: context.session.user.id,
			});
			await context.db
				.update(waitlist)
				.set({ invitedAt: new Date() })
				.where(eq(waitlist.email, email));
			return { token: value, email };
		}),

	revokeInvite: adminProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			await context.db
				.delete(invite)
				.where(and(eq(invite.id, input.id), isNull(invite.usedAt)));
		}),
};

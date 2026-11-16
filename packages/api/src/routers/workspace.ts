import { user } from "@mail/db/schema/auth";
import { mailbox } from "@mail/db/schema/mail";
import {
	domain,
	invite,
	waitlist,
	workspace,
	workspaceMember,
} from "@mail/db/schema/workspace";
import { ORPCError } from "@orpc/server";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import {
	adminProcedure,
	isPlatformAdmin,
	publicProcedure,
	workspaceProcedure,
} from "../index";
import { assertRate, sendingLimits, sentLastDay } from "../limits";
import { PRODUCT, planFor } from "../plans";
import { sendSystemMail } from "../system-mail";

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
			suspended: context.workspace.status === "suspended",
			sending: {
				...sendingLimits(context.workspace),
				sentLastDay: await sentLastDay(context.db, context.workspace.id),
			},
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
			assertRate(`access:${context.ip ?? "unknown"}`, 5, 60 * 60 * 1000);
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
				/** Email the invite link to the person, from the service's own address. */
				send: z.boolean().default(true),
			}),
		)
		.handler(async ({ context, input }) => {
			const email = input.email.toLowerCase();
			const [existing] = await context.db
				.select({ id: user.id })
				.from(user)
				.where(eq(user.email, email))
				.limit(1);
			if (existing) {
				throw new ORPCError("CONFLICT", {
					message: `${email} already has an account`,
				});
			}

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

			// The invite exists either way; if the email fails the operator can
			// still copy the link.
			let sent = false;
			let sendError: string | null = null;
			if (input.send) {
				try {
					await sendSystemMail(context.mail, {
						to: email,
						subject: `Your invite to ${PRODUCT}`,
						text: [
							"Hi,",
							"",
							`You're invited to ${PRODUCT}: email on your own domain, in a fast, quiet inbox.`,
							"",
							"Create your account here:",
							`${context.mail.appUrl}/signup?invite=${value}`,
							"",
							"The link works once and only for this email address.",
							"",
							`${PRODUCT}`,
						].join("\n"),
					});
					sent = true;
				} catch (error) {
					sendError =
						error instanceof Error
							? error.message
							: "The email could not be sent";
				}
			}
			return { token: value, email, sent, sendError };
		}),

	/** Every workspace, with what it holds and how much it has been sending. */
	workspaces: adminProcedure.handler(async ({ context }) => {
		const rows = await context.db
			.select({
				id: workspace.id,
				name: workspace.name,
				plan: workspace.plan,
				status: workspace.status,
				createdAt: workspace.createdAt,
				owner: user.email,
			})
			.from(workspace)
			.leftJoin(
				workspaceMember,
				and(
					eq(workspaceMember.workspaceId, workspace.id),
					eq(workspaceMember.role, "owner"),
				),
			)
			.leftJoin(user, eq(user.id, workspaceMember.userId))
			.orderBy(desc(workspace.createdAt))
			.limit(500);
		return Promise.all(
			rows.map(async (row) => {
				const [[domains], [addresses], sent] = await Promise.all([
					context.db
						.select({ value: count() })
						.from(domain)
						.where(eq(domain.workspaceId, row.id)),
					context.db
						.select({ value: count() })
						.from(mailbox)
						.where(eq(mailbox.workspaceId, row.id)),
					sentLastDay(context.db, row.id),
				]);
				return {
					...row,
					domains: domains?.value ?? 0,
					addresses: addresses?.value ?? 0,
					sentLastDay: sent,
				};
			}),
		);
	}),

	/** Suspends or restores a workspace. Suspended workspaces cannot send. */
	setStatus: adminProcedure
		.input(
			z.object({ id: z.string(), status: z.enum(["active", "suspended"]) }),
		)
		.handler(async ({ context, input }) => {
			const [target] = await context.db
				.select({ plan: workspace.plan })
				.from(workspace)
				.where(eq(workspace.id, input.id))
				.limit(1);
			if (!target)
				throw new ORPCError("NOT_FOUND", { message: "Workspace not found" });
			if (target.plan === "internal" && input.status === "suspended") {
				throw new ORPCError("BAD_REQUEST", {
					message: "The operator workspace cannot be suspended",
				});
			}
			await context.db
				.update(workspace)
				.set({ status: input.status })
				.where(eq(workspace.id, input.id));
		}),

	revokeInvite: adminProcedure
		.input(z.object({ id: z.string() }))
		.handler(async ({ context, input }) => {
			await context.db
				.delete(invite)
				.where(and(eq(invite.id, input.id), isNull(invite.usedAt)));
		}),
};

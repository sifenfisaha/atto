import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@mail/db";
import * as schema from "@mail/db/schema/auth";
import {
	invite,
	platformAdmin,
	workspace,
	workspaceMember,
} from "@mail/db/schema/workspace";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { and, count, eq, isNull } from "drizzle-orm";

export type AuthConfig = {
	BETTER_AUTH_URL: string;
	BETTER_AUTH_SECRET: string;
};

export type AuthMailer = (message: {
	to: string;
	subject: string;
	text: string;
}) => Promise<void>;

/** The invite token sent with a sign-up request, if any. */
function inviteTokenFrom(context: unknown): string | null {
	const ctx = context as {
		body?: { inviteToken?: unknown };
		headers?: Headers;
		request?: Request;
	} | null;
	const token =
		ctx?.body?.inviteToken ??
		ctx?.headers?.get?.("x-invite-token") ??
		ctx?.request?.headers.get("x-invite-token");
	return typeof token === "string" && token ? token : null;
}

export function createAuth(
	env: AuthConfig,
	database: Database,
	options: { productName: string; sendMail: AuthMailer },
) {
	const findInvite = async (email: string, token: string | null) => {
		if (!token) return null;
		const [row] = await database
			.select()
			.from(invite)
			.where(and(eq(invite.token, token), isNull(invite.usedAt)))
			.limit(1);
		return row && row.email.toLowerCase() === email.toLowerCase() ? row : null;
	};

	return betterAuth({
		database: drizzleAdapter(database, {
			provider: "sqlite",
			schema,
		}),
		trustedOrigins: [env.BETTER_AUTH_URL],
		emailAndPassword: {
			enabled: true,
			minPasswordLength: 10,
			// A reset link is good for an hour, and using it signs every device out.
			resetPasswordTokenExpiresIn: 60 * 60,
			revokeSessionsOnPasswordReset: true,
			sendResetPassword: async ({ user, url }) => {
				await options.sendMail({
					to: user.email,
					subject: `Reset your ${options.productName} password`,
					text: [
						`Hi ${user.name},`,
						"",
						`Someone asked to reset the password for your ${options.productName} account. If that was you, choose a new one here:`,
						url,
						"",
						"The link works for one hour. If you did not ask for this, ignore this email and your password stays the same.",
						"",
						options.productName,
					].join("\n"),
				});
			},
		},
		// Slows down password guessing and reset-email flooding.
		rateLimit: {
			enabled: true,
			window: 60,
			max: 100,
			customRules: {
				"/sign-in/email": { window: 60, max: 8 },
				"/sign-up/email": { window: 60, max: 5 },
				"/request-password-reset": { window: 300, max: 3 },
				"/reset-password": { window: 60, max: 5 },
			},
		},
		databaseHooks: {
			user: {
				create: {
					// Sign-up is by invitation. The one exception is the very first
					// account, which sets the service up and becomes its operator.
					before: async (user, context) => {
						const [row] = await database
							.select({ value: count() })
							.from(schema.user);
						if ((row?.value ?? 0) === 0) return;
						if (!(await findInvite(user.email, inviteTokenFrom(context)))) {
							throw new APIError("FORBIDDEN", {
								message:
									"Sign-up is by invitation. Use the link from your invite, with the email address it was sent to.",
							});
						}
					},
					// Every account gets its own workspace to hold its domains and addresses.
					after: async (user, context) => {
						const [row] = await database
							.select({ value: count() })
							.from(schema.user);
						if ((row?.value ?? 0) === 1) {
							await database
								.insert(platformAdmin)
								.values({ userId: user.id })
								.onConflictDoNothing();
						}
						const used = await findInvite(user.email, inviteTokenFrom(context));
						if (used) {
							await database
								.update(invite)
								.set({ usedAt: new Date() })
								.where(eq(invite.id, used.id));
						}
						const workspaceId = crypto.randomUUID();
						await database.insert(workspace).values({
							id: workspaceId,
							name: `${user.name.trim() || "My"} workspace`,
						});
						await database
							.insert(workspaceMember)
							.values({ workspaceId, userId: user.id, role: "owner" });
					},
				},
			},
		},
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		plugins: [nextCookies()],
	});
}

export type Session = ReturnType<typeof createAuth>["$Infer"]["Session"];

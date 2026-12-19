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
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins/email-otp";
import { and, count, eq, inArray, isNull } from "drizzle-orm";

export type AuthConfig = {
	NODE_ENV: string;
	BETTER_AUTH_URL: string;
	BETTER_AUTH_SECRET: string;
};

export type AuthMailer = (message: {
	to: string;
	subject: string;
	text: string;
}) => Promise<void>;

/** How long a sign-up code works. */
const CODE_MINUTES = 10;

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

	/**
	 * Removes an account nobody has proven the email of, with its (empty)
	 * workspace, so a new sign-up for that email starts clean. Otherwise a
	 * stranger could register someone's address first and keep the password
	 * the real owner would later verify.
	 */
	const dropUnverified = async (email: string) => {
		const [stale] = await database
			.select({ id: schema.user.id })
			.from(schema.user)
			.where(
				and(eq(schema.user.email, email), eq(schema.user.emailVerified, false)),
			)
			.limit(1);
		if (!stale) return;
		const owned = await database
			.select({ id: workspaceMember.workspaceId })
			.from(workspaceMember)
			.where(eq(workspaceMember.userId, stale.id));
		if (owned.length > 0) {
			await database.delete(workspace).where(
				inArray(
					workspace.id,
					owned.map((row) => row.id),
				),
			);
		}
		await database.delete(schema.user).where(eq(schema.user.id, stale.id));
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
			// Sign-up sends a code; the account works once the code is entered.
			requireEmailVerification: true,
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
		// Entering the code signs the new account in.
		emailVerification: { autoSignInAfterVerification: true },
		// Slows down password guessing, code guessing and email flooding.
		rateLimit: {
			enabled: true,
			window: 60,
			max: 100,
			customRules: {
				"/sign-in/email": { window: 60, max: 8 },
				"/sign-up/email": { window: 60, max: 5 },
				"/request-password-reset": { window: 300, max: 3 },
				"/reset-password": { window: 60, max: 5 },
				"/email-otp/send-verification-otp": { window: 60, max: 3 },
				"/email-otp/verify-email": { window: 60, max: 10 },
			},
		},
		// The code plugin also offers signing in and resetting a password by
		// code. Only email verification is used.
		disabledPaths: [
			"/sign-in/email-otp",
			"/email-otp/check-verification-otp",
			"/email-otp/request-password-reset",
			"/email-otp/reset-password",
			"/forget-password/email-otp",
			"/email-otp/request-email-change",
			"/email-otp/change-email",
		],
		hooks: {
			before: createAuthMiddleware(async (ctx) => {
				const body = ctx.body as
					| { email?: unknown; password?: unknown }
					| undefined;
				if (typeof body?.email !== "string") return;
				const email = body.email.toLowerCase();
				if (ctx.path === "/sign-up/email") await dropUnverified(email);
				// A code proves who reads the inbox, not who chose the password. If
				// someone signed up with this email after you did, the account now
				// holds their password and your code would confirm it for them. So a
				// code only works together with the account's password.
				if (ctx.path === "/email-otp/verify-email") {
					const found = await ctx.context.internalAdapter.findUserByEmail(
						email,
						{ includeAccounts: true },
					);
					if (!found) return;
					const hash = found.accounts.find(
						(account) => account.providerId === "credential",
					)?.password;
					const password =
						typeof body.password === "string" ? body.password : "";
					if (!hash || !(await ctx.context.password.verify({ hash, password })))
						throw new APIError("FORBIDDEN", {
							code: "SIGN_UP_REPLACED",
							message:
								"This email was used for a newer sign-up, so this code can't confirm it. Sign up again to get a new code.",
						});
				}
			}),
		},
		databaseHooks: {
			user: {
				create: {
					// Every account gets its own workspace to hold its domains and
					// addresses. The very first account sets the service up and
					// becomes its operator.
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
						// An invite is no longer needed, but one that was used is spent.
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
		plugins: [
			emailOTP({
				otpLength: 6,
				expiresIn: CODE_MINUTES * 60,
				allowedAttempts: 5,
				storeOTP: "hashed",
				// Sign-up and the verify-email endpoints send a code, not a link.
				overrideDefaultEmailVerification: true,
				// A code never creates an account; only sign-up does.
				disableSignUp: true,
				sendVerificationOTP: async ({ email, otp, type }) => {
					if (type !== "email-verification") return;
					if (env.NODE_ENV === "development") {
						console.log(`[auth] Sign-up code for ${email}: ${otp}`);
					}
					await options.sendMail({
						to: email,
						subject: `${otp} is your ${options.productName} code`,
						text: [
							`Your ${options.productName} code is ${otp}.`,
							"",
							`Enter it to confirm your email address. It works for ${CODE_MINUTES} minutes.`,
							"",
							"If you did not ask for this, ignore this email. Nothing happens without the code.",
							"",
							options.productName,
						].join("\n"),
					});
				},
			}),
			nextCookies(),
		],
	});
}

export type Session = ReturnType<typeof createAuth>["$Infer"]["Session"];

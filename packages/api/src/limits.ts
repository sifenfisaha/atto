import type { Database } from "@mail/db";
import { sendEvent } from "@mail/db/schema/workspace";
import { ORPCError } from "@orpc/server";
import { and, eq, gt, sum } from "drizzle-orm";

import { planFor, WARM_UP } from "./plans";

export type WorkspaceState = {
	id: string;
	plan: string;
	status: "active" | "suspended";
	createdAt: Date;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Refuses changes from a workspace the operator has suspended. */
export function assertActive(workspace: WorkspaceState) {
	if (workspace.status === "suspended") {
		throw new ORPCError("FORBIDDEN", {
			message:
				"This workspace is suspended, so it cannot send mail or add anything. Contact support to resolve it.",
		});
	}
}

/** The sending limits that apply to a workspace right now. */
export function sendingLimits(workspace: WorkspaceState) {
	const plan = planFor(workspace.plan);
	const warmingUp =
		workspace.plan !== "internal" &&
		Date.now() - workspace.createdAt.getTime() < WARM_UP.days * DAY_MS;
	return {
		warmingUp,
		perMessage: plan.maxRecipientsPerMessage,
		perAddress: warmingUp ? WARM_UP.dailyRecipients : plan.dailyRecipients,
		perWorkspace: warmingUp
			? WARM_UP.dailyRecipientsWorkspace
			: plan.dailyRecipientsWorkspace,
	};
}

async function sentSince(
	db: Database,
	since: Date,
	where: ReturnType<typeof eq>,
) {
	const [row] = await db
		.select({ value: sum(sendEvent.recipients) })
		.from(sendEvent)
		.where(and(where, gt(sendEvent.createdAt, since)));
	return Number(row?.value ?? 0);
}

/**
 * Checks a message against the workspace's sending limits before it goes out.
 * One abusive sender damages delivery for every customer, so these are firm.
 */
export async function assertCanSend(
	db: Database,
	workspace: WorkspaceState,
	mailboxId: string,
	recipients: number,
) {
	assertActive(workspace);
	const limits = sendingLimits(workspace);
	if (recipients > limits.perMessage) {
		throw new ORPCError("BAD_REQUEST", {
			message: `A message can go to at most ${limits.perMessage} people. This one has ${recipients}.`,
		});
	}
	const since = new Date(Date.now() - DAY_MS);
	const [byAddress, byWorkspace] = await Promise.all([
		sentSince(db, since, eq(sendEvent.mailboxId, mailboxId)),
		sentSince(db, since, eq(sendEvent.workspaceId, workspace.id)),
	]);
	const reason = limits.warmingUp
		? ` New workspaces start with a lower limit for their first ${WARM_UP.days} days.`
		: "";
	if (byAddress + recipients > limits.perAddress) {
		throw new ORPCError("TOO_MANY_REQUESTS", {
			message: `This address has reached its limit of ${limits.perAddress} recipients in 24 hours.${reason} Try again later.`,
		});
	}
	if (byWorkspace + recipients > limits.perWorkspace) {
		throw new ORPCError("TOO_MANY_REQUESTS", {
			message: `Your workspace has reached its limit of ${limits.perWorkspace} recipients in 24 hours.${reason} Try again later.`,
		});
	}
}

export async function recordSend(
	db: Database,
	workspaceId: string,
	mailboxId: string,
	recipients: number,
) {
	await db
		.insert(sendEvent)
		.values({ id: crypto.randomUUID(), workspaceId, mailboxId, recipients });
}

/** Recipients a workspace has written to in the last 24 hours. */
export const sentLastDay = (db: Database, workspaceId: string) =>
	sentSince(
		db,
		new Date(Date.now() - DAY_MS),
		eq(sendEvent.workspaceId, workspaceId),
	);

/**
 * A small in-memory limiter for public endpoints. It resets when the server
 * restarts, which is fine for slowing down a script hammering a form.
 */
const hits = new Map<string, number[]>();

/** Refuses once `key` has `max` hits inside the window, without adding one. */
export function assertUnderRate(key: string, max: number, windowMs: number) {
	const now = Date.now();
	const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
	hits.set(key, recent);
	if (recent.length >= max) {
		throw new ORPCError("TOO_MANY_REQUESTS", {
			message: "Too many attempts. Try again later.",
		});
	}
}

export function recordHit(key: string) {
	if (hits.size > 5000) hits.clear();
	hits.set(key, [...(hits.get(key) ?? []), Date.now()]);
}

export function assertRate(key: string, max: number, windowMs: number) {
	assertUnderRate(key, max, windowMs);
	recordHit(key);
}

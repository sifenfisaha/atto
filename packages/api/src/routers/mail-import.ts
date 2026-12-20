import { ORPCError } from "@orpc/server";
import { z } from "zod";

import { ImportError, openImap } from "../imap-source";
import { workspaceProcedure } from "../index";
import { jmapTarget } from "../jmap-target";
import {
	assertActive,
	assertRate,
	assertUnderRate,
	recordHit,
} from "../limits";
import { findWorkspaceMailbox, mailClient } from "../mail";
import {
	cancelImport,
	type ImportJob,
	importJob,
	isRunning,
	startImport,
} from "../mail-import";

const HOUR = 60 * 60_000;
/** Failed sign-ins at other hosts, per workspace: keeps this from guessing passwords. */
export const MAX_FAILED_LOGINS = 10;
/** Imports started, per workspace. */
export const MAX_STARTS = 30;

/** What the page sees of a job: never the password. */
const view = (job: ImportJob | null) =>
	job && {
		status: job.status,
		host: job.host,
		username: job.username,
		startedAt: job.startedAt,
		finishedAt: job.finishedAt,
		error: job.error,
		problems: job.problems,
		folders: job.folders.map((folder) => ({ ...folder })),
	};

const target = z.object({ mailboxId: z.string().min(1) });

export const mailImportRouter = {
	status: workspaceProcedure
		.input(target)
		.handler(async ({ context, input }) => {
			await findWorkspaceMailbox(
				context.db,
				context.workspace.id,
				input.mailboxId,
			);
			return view(importJob(input.mailboxId));
		}),

	start: workspaceProcedure
		.input(
			target.extend({
				host: z
					.string()
					.trim()
					.toLowerCase()
					.regex(
						/^[a-z0-9.-]{1,253}$/,
						"Enter a server name, like mail.example.com",
					),
				port: z.number().int().min(1).max(65535),
				username: z.string().trim().min(1).max(320),
				password: z.string().min(1).max(1000),
			}),
		)
		.handler(async ({ context, input }) => {
			assertActive(context.workspace);
			const row = await findWorkspaceMailbox(
				context.db,
				context.workspace.id,
				input.mailboxId,
			);
			if (isRunning(row.id))
				throw new ORPCError("CONFLICT", {
					message: "An import into this address is already running.",
				});
			const failures = `import-login:${context.workspace.id}`;
			assertUnderRate(failures, MAX_FAILED_LOGINS, HOUR);
			assertRate(`import:${context.workspace.id}`, MAX_STARTS, HOUR);

			const target = jmapTarget(
				await mailClient(context, context.session.user.id, row.id),
			);
			try {
				const source = await openImap(input);
				return view(
					startImport(
						row.id,
						{ host: input.host, username: input.username },
						source,
						target,
					),
				);
			} catch (error) {
				if (!(error instanceof ImportError)) throw error;
				if (error.kind === "wrong-password") recordHit(failures);
				throw new ORPCError("BAD_REQUEST", {
					message: error.message,
					data: { kind: error.kind },
				});
			}
		}),

	cancel: workspaceProcedure
		.input(target)
		.handler(async ({ context, input }) => {
			await findWorkspaceMailbox(
				context.db,
				context.workspace.id,
				input.mailboxId,
			);
			cancelImport(input.mailboxId);
			return view(importJob(input.mailboxId));
		}),
};

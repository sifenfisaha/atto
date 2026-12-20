"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useState } from "react";

import type { MailAddress } from "@/components/app-context";
import {
	Button,
	Field,
	Input,
	Modal,
	ModalBody,
	ModalFooter,
	Spinner,
} from "@/components/ui";
import { unbroken } from "@/lib/format";
import { orpc } from "@/utils/orpc";

const ROLE_LABELS: Record<string, string> = {
	inbox: "Inbox",
	sent: "Sent",
	drafts: "Drafts",
	trash: "Trash",
	junk: "Junk",
	archive: "Archive",
};

type Job = NonNullable<
	Awaited<ReturnType<typeof import("@/utils/orpc").client.mailImport.status>>
>;

const plural = (count: number, word: string) =>
	`${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

function ImportForm({
	address,
	onStarted,
}: {
	address: MailAddress;
	onStarted: (job: Job) => void;
}) {
	const domain = address.email.slice(address.email.indexOf("@") + 1);
	const [host, setHost] = useState(`mail.${domain}`);
	const [port, setPort] = useState("993");
	const [username, setUsername] = useState(address.email);
	const [password, setPassword] = useState("");
	const start = useMutation(
		orpc.mailImport.start.mutationOptions({
			onSuccess: (job) => {
				setPassword("");
				if (job) onStarted(job);
			},
		}),
	);
	return (
		<form
			id="import-form"
			onSubmit={(event) => {
				event.preventDefault();
				start.mutate({
					mailboxId: address.id,
					host,
					port: Number(port),
					username,
					password,
				});
			}}
		>
			<ModalBody>
				<p className="text-muted-foreground text-[13px] leading-relaxed">
					Atto copies every folder from your old host into{" "}
					{unbroken(address.email)}, with its dates and read and flagged state.
					Your old mail stays where it is, and running this again skips anything
					already here.
				</p>
				<div className="grid grid-cols-[minmax(0,1fr)_88px] gap-3">
					<Field label="Old mail server">
						<Input
							required
							value={host}
							onChange={(event) => setHost(event.target.value.trim())}
							autoCapitalize="off"
							spellCheck={false}
							className="h-9"
						/>
					</Field>
					<Field label="Port">
						<Input
							required
							inputMode="numeric"
							value={port}
							onChange={(event) =>
								setPort(event.target.value.replace(/\D/g, "").slice(0, 5))
							}
							className="h-9 tabular-nums"
						/>
					</Field>
				</div>
				<Field label="Username">
					<Input
						required
						value={username}
						onChange={(event) => setUsername(event.target.value)}
						autoCapitalize="off"
						spellCheck={false}
						className="h-9"
					/>
				</Field>
				<Field
					label="Password at the old host"
					hint="Used once to copy your mail. Atto doesn't keep it."
				>
					<Input
						required
						autoFocus
						type="password"
						autoComplete="off"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						className="h-9"
					/>
				</Field>
				{start.error ? (
					<p
						role="alert"
						className="text-destructive flex gap-2 text-[13px] leading-relaxed"
					>
						<CircleAlert className="mt-0.5 size-4 shrink-0" />
						{start.error.message}
					</p>
				) : null}
			</ModalBody>
			<ModalFooter>
				<Button
					type="submit"
					variant="primary"
					loading={start.isPending}
					disabled={!host || !port || !username || !password}
				>
					{start.isPending ? "Connecting" : "Start copying"}
				</Button>
			</ModalFooter>
		</form>
	);
}

function Progress({ job }: { job: Job }) {
	return (
		<ul className="border-border divide-border divide-y rounded-lg border">
			{job.folders.map((folder) => {
				const done = folder.copied + folder.skipped + folder.failed;
				return (
					<li
						key={folder.name}
						className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]"
					>
						<span className="min-w-0 truncate">
							{folder.role ? ROLE_LABELS[folder.role] : folder.name}
						</span>
						<span className="text-muted-foreground shrink-0 tabular-nums">
							{folder.total === 0
								? "Empty"
								: `${done.toLocaleString()} of ${folder.total.toLocaleString()}`}
							{folder.skipped ? ` · ${folder.skipped} already here` : ""}
							{folder.failed ? ` · ${folder.failed} failed` : ""}
						</span>
					</li>
				);
			})}
		</ul>
	);
}

function summary(job: Job) {
	const total = (key: "copied" | "skipped" | "failed") =>
		job.folders.reduce((sum, folder) => sum + folder[key], 0);
	const parts = [`${plural(total("copied"), "message")} copied`];
	if (total("skipped")) parts.push(`${total("skipped")} already here`);
	if (total("failed")) parts.push(`${total("failed")} failed`);
	return parts.join(", ");
}

export function ImportDialog({
	address,
	onClose,
}: {
	address: MailAddress;
	onClose: () => void;
}) {
	const queryClient = useQueryClient();
	const status = useQuery(
		orpc.mailImport.status.queryOptions({
			input: { mailboxId: address.id },
			refetchInterval: (query) =>
				query.state.data?.status === "copying" ? 1000 : false,
		}),
	);
	const [again, setAgain] = useState(false);
	const cancel = useMutation(
		orpc.mailImport.cancel.mutationOptions({
			onSuccess: () =>
				queryClient.invalidateQueries({
					queryKey: orpc.mailImport.status.key(),
				}),
		}),
	);
	const job = status.data ?? null;
	const showForm = !job || (again && job.status !== "copying");

	return (
		<Modal
			open
			onOpenChange={(open) => !open && onClose()}
			title="Import old mail"
			description={`Copy mail from your previous provider into ${unbroken(address.email)}.`}
		>
			{status.isPending ? (
				<div className="grid h-32 place-items-center">
					<Spinner />
				</div>
			) : showForm ? (
				<ImportForm
					address={address}
					onStarted={(started) => {
						queryClient.setQueryData(
							orpc.mailImport.status.queryKey({
								input: { mailboxId: address.id },
							}),
							started,
						);
						setAgain(false);
					}}
				/>
			) : (
				<>
					<ModalBody>
						<div className="flex items-start gap-2.5 text-[13px] leading-relaxed">
							{job.status === "copying" ? (
								<Spinner className="mt-0.5 size-4" />
							) : job.status === "done" ? (
								<CircleCheck className="text-success mt-0.5 size-4 shrink-0" />
							) : (
								<CircleAlert className="text-muted-foreground mt-0.5 size-4 shrink-0" />
							)}
							<p aria-live="polite">
								{job.status === "copying"
									? `Copying from ${unbroken(job.host)}. You can close this window: the copy carries on.`
									: job.status === "done"
										? `Done. ${summary(job)}.`
										: job.status === "cancelled"
											? `Stopped. ${summary(job)}. Run it again to copy the rest.`
											: `${job.error} ${summary(job)} so far.`}
							</p>
						</div>
						<Progress job={job} />
						{job.problems.length ? (
							<ul className="text-muted-foreground list-disc pl-5 text-[12.5px]">
								{job.problems.map((problem) => (
									<li key={problem}>{problem}</li>
								))}
							</ul>
						) : null}
					</ModalBody>
					<ModalFooter>
						{job.status === "copying" ? (
							<Button
								variant="ghost"
								loading={cancel.isPending}
								onClick={() => cancel.mutate({ mailboxId: address.id })}
							>
								Cancel import
							</Button>
						) : (
							<Button variant="ghost" onClick={() => setAgain(true)}>
								Run again
							</Button>
						)}
						<Button variant="primary" onClick={onClose}>
							{job.status === "copying" ? "Close" : "Done"}
						</Button>
					</ModalFooter>
				</>
			)}
		</Modal>
	);
}

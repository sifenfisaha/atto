"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Plus, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { useApp } from "@/components/app-context";
import { Page } from "@/components/page";
import {
	Badge,
	Button,
	EmptyState,
	Field,
	Input,
	Modal,
	ModalBody,
	ModalFooter,
	Spinner,
	Tip,
} from "@/components/ui";
import { orpc } from "@/utils/orpc";

const inviteLink = (token: string) =>
	`${window.location.origin}/signup?invite=${token}`;

async function copy(text: string, done: string) {
	try {
		await navigator.clipboard.writeText(text);
		toast.success(done);
	} catch {
		toast.error("Could not copy to the clipboard");
	}
}

function Stat({ label, value }: { label: string; value: number | undefined }) {
	return (
		<div className="border-border rounded-lg border px-4 py-3">
			<div className="text-muted-foreground text-[12px]">{label}</div>
			<div className="mt-0.5 text-[20px] font-semibold tracking-tight tabular-nums">
				{value ?? "–"}
			</div>
		</div>
	);
}

function InviteDialog({
	open,
	onOpenChange,
	presetEmail,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	presetEmail: string;
}) {
	const queryClient = useQueryClient();
	const [email, setEmail] = useState(presetEmail);
	const [note, setNote] = useState("");
	const [send, setSend] = useState(true);
	const [created, setCreated] = useState<string | null>(null);
	const [outcome, setOutcome] = useState<{
		sent: boolean;
		sendError: string | null;
	} | null>(null);
	const create = useMutation(
		orpc.admin.createInvite.mutationOptions({
			onSuccess: async ({ token, sent, sendError }) => {
				await queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
				setOutcome({ sent, sendError });
				setCreated(inviteLink(token));
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			title={
				created
					? outcome?.sent
						? "Invite sent"
						: "Invite ready"
					: "Invite someone"
			}
			description={
				created
					? outcome?.sent
						? `We emailed the invite to ${email}. You can also copy the link below.`
						: outcome?.sendError
							? `The email could not be sent (${outcome.sendError}). Copy the link and send it to ${email} yourself.`
							: `Send this link to ${email}. It works once, and only for that email address.`
					: "They get a personal link to create an account and their own workspace."
			}
		>
			{created ? (
				<>
					<ModalBody>
						<div className="border-border bg-hover flex items-center gap-2 rounded-md border py-1.5 pr-1.5 pl-3">
							<span className="min-w-0 flex-1 truncate font-mono text-[12px]">
								{created}
							</span>
							<Button
								size="sm"
								onClick={() => copy(created, "Invite link copied")}
							>
								<Copy />
								Copy
							</Button>
						</div>
					</ModalBody>
					<ModalFooter>
						<Button variant="primary" onClick={() => onOpenChange(false)}>
							Done
						</Button>
					</ModalFooter>
				</>
			) : (
				<form
					onSubmit={(event) => {
						event.preventDefault();
						create.mutate({ email, note: note || undefined, send });
					}}
				>
					<ModalBody>
						<Field label="Email">
							<Input
								autoFocus
								required
								type="email"
								value={email}
								onChange={(event) => setEmail(event.target.value)}
								placeholder="name@company.com"
								className="h-9"
							/>
						</Field>
						<Field
							label="Note"
							hint="Only you see this. Who they are, or why you invited them."
						>
							<Input
								value={note}
								onChange={(event) => setNote(event.target.value)}
								className="h-9"
							/>
						</Field>
						<label className="flex cursor-pointer items-center gap-2.5 text-[13px]">
							<input
								type="checkbox"
								checked={send}
								onChange={(event) => setSend(event.target.checked)}
								className="accent-brand size-3.5"
							/>
							Email the invite to them
						</label>
					</ModalBody>
					<ModalFooter>
						<Button variant="ghost" onClick={() => onOpenChange(false)}>
							Cancel
						</Button>
						<Button
							type="submit"
							variant="primary"
							loading={create.isPending}
							disabled={!email}
						>
							Create invite
						</Button>
					</ModalFooter>
				</form>
			)}
		</Modal>
	);
}

export default function AdminPage() {
	const { workspace } = useApp();
	const queryClient = useQueryClient();
	const enabled = Boolean(workspace?.isOperator);
	const overview = useQuery(orpc.admin.overview.queryOptions({ enabled }));
	const invites = useQuery(orpc.admin.invites.queryOptions({ enabled }));
	const waitlist = useQuery(orpc.admin.waitlist.queryOptions({ enabled }));
	const workspaces = useQuery(orpc.admin.workspaces.queryOptions({ enabled }));
	const [dialog, setDialog] = useState<{ email: string } | null>(null);
	const setStatus = useMutation(
		orpc.admin.setStatus.mutationOptions({
			onSuccess: () =>
				queryClient.invalidateQueries({ queryKey: orpc.admin.key() }),
			onError: (error) => toast.error(error.message),
		}),
	);
	const revoke = useMutation(
		orpc.admin.revokeInvite.mutationOptions({
			onSuccess: () =>
				queryClient.invalidateQueries({ queryKey: orpc.admin.key() }),
			onError: (error) => toast.error(error.message),
		}),
	);

	if (workspace && !workspace.isOperator) {
		return (
			<EmptyState
				title="Not available"
				description="This page is for the service operator."
			/>
		);
	}

	const waiting = (waitlist.data ?? []).filter((entry) => !entry.invitedAt);

	return (
		<Page
			title="Operator"
			description="Who gets in, who is here, and how much each workspace is sending."
			action={
				<Button variant="primary" onClick={() => setDialog({ email: "" })}>
					<Plus />
					Invite
				</Button>
			}
		>
			<div className="grid grid-cols-2 gap-3 md:grid-cols-4">
				<Stat label="Workspaces" value={overview.data?.workspaces} />
				<Stat label="Domains" value={overview.data?.domains} />
				<Stat label="Addresses" value={overview.data?.addresses} />
				<Stat label="Waiting for access" value={overview.data?.waiting} />
			</div>

			<section className="flex flex-col gap-3">
				<h2 className="text-[13px] font-medium">Requests</h2>
				<div className="border-border overflow-hidden rounded-lg border">
					{waitlist.isPending ? (
						<div className="grid h-24 place-items-center">
							<Spinner />
						</div>
					) : waiting.length === 0 ? (
						<p className="text-muted-foreground px-4 py-6 text-center">
							Nobody is waiting. Requests from the landing page show up here.
						</p>
					) : (
						waiting.map((entry) => (
							<div
								key={entry.id}
								className="border-border flex items-center gap-4 border-b px-4 py-2.5 last:border-b-0"
							>
								<div className="min-w-0 flex-1">
									<div className="truncate font-medium">{entry.email}</div>
									<div className="text-muted-foreground truncate text-[12.5px]">
										{[entry.name, entry.domain].filter(Boolean).join(" · ") ||
											"No details given"}
									</div>
								</div>
								<span className="text-subtle shrink-0 text-[12px]">
									{new Date(entry.createdAt).toLocaleDateString(undefined, {
										month: "short",
										day: "numeric",
									})}
								</span>
								<Button
									size="sm"
									onClick={() => setDialog({ email: entry.email })}
								>
									<UserPlus />
									Invite
								</Button>
							</div>
						))
					)}
				</div>
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="text-[13px] font-medium">Invites</h2>
				<div className="border-border overflow-hidden rounded-lg border">
					{invites.isPending ? (
						<div className="grid h-24 place-items-center">
							<Spinner />
						</div>
					) : (invites.data ?? []).length === 0 ? (
						<p className="text-muted-foreground px-4 py-6 text-center">
							No invites yet.
						</p>
					) : (
						(invites.data ?? []).map((item) => (
							<div
								key={item.id}
								className="border-border flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0"
							>
								<div className="min-w-0 flex-1">
									<div className="truncate font-medium">{item.email}</div>
									{item.note ? (
										<div className="text-muted-foreground truncate text-[12.5px]">
											{item.note}
										</div>
									) : null}
								</div>
								{item.usedAt ? (
									<Badge tone="success">
										<Check className="size-3" />
										Joined
									</Badge>
								) : (
									<>
										<Badge tone="neutral">Not used yet</Badge>
										<Tip label="Copy invite link" side="top">
											<Button
												variant="ghost"
												size="icon"
												aria-label={`Copy invite link for ${item.email}`}
												onClick={() =>
													copy(inviteLink(item.token), "Invite link copied")
												}
											>
												<Copy />
											</Button>
										</Tip>
										<Tip label="Revoke" side="top">
											<Button
												variant="ghost"
												size="icon"
												aria-label={`Revoke invite for ${item.email}`}
												onClick={() => revoke.mutate({ id: item.id })}
											>
												<Trash2 />
											</Button>
										</Tip>
									</>
								)}
							</div>
						))
					)}
				</div>
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="text-[13px] font-medium">Workspaces</h2>
				<div className="border-border overflow-hidden rounded-lg border">
					{workspaces.isPending ? (
						<div className="grid h-24 place-items-center">
							<Spinner />
						</div>
					) : (
						(workspaces.data ?? []).map((item) => (
							<div
								key={item.id}
								className="border-border flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-2.5 last:border-b-0"
							>
								<div className="min-w-0 flex-1">
									<div className="truncate font-medium">{item.name}</div>
									<div className="text-muted-foreground truncate text-[12.5px]">
										{item.owner ?? "No owner"}
									</div>
								</div>
								<span className="text-muted-foreground text-[12.5px] tabular-nums">
									{item.domains} domains · {item.addresses} addresses ·{" "}
									{item.sentLastDay} sent in 24h
								</span>
								{item.status === "suspended" ? (
									<Badge tone="danger" dot>
										Suspended
									</Badge>
								) : (
									<Badge tone="success" dot>
										Active
									</Badge>
								)}
								{item.plan === "internal" ? (
									<Badge tone="neutral">Yours</Badge>
								) : (
									<Button
										size="sm"
										variant={
											item.status === "suspended" ? "secondary" : "danger"
										}
										loading={
											setStatus.isPending && setStatus.variables?.id === item.id
										}
										onClick={() =>
											setStatus.mutate({
												id: item.id,
												status:
													item.status === "suspended" ? "active" : "suspended",
											})
										}
									>
										{item.status === "suspended" ? "Restore" : "Suspend"}
									</Button>
								)}
							</div>
						))
					)}
				</div>
			</section>

			{dialog ? (
				<InviteDialog
					key={dialog.email}
					open
					onOpenChange={(open) => !open && setDialog(null)}
					presetEmail={dialog.email}
				/>
			) : null}
		</Page>
	);
}

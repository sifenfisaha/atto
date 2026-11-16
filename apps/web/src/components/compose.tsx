"use client";

import { Dialog } from "@base-ui/react/dialog";
import type { Address } from "@mail/jmap/mail";
import { cn } from "@mail/ui/lib/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Paperclip, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { formatBytes, parseAddress } from "@/lib/format";
import { orpc } from "@/utils/orpc";

import { useApp } from "./app-context";
import {
	Button,
	Kbd,
	Menu,
	MenuContent,
	MenuItem,
	MenuTrigger,
	Spinner,
	Tip,
	useModKey,
} from "./ui";

export type ComposeAttachment = {
	blobId: string;
	name: string;
	type: string;
	size: number;
};

export type ComposeInit = {
	title?: string;
	to?: Address[];
	cc?: Address[];
	bcc?: Address[];
	subject?: string;
	text?: string;
	inReplyTo?: string[];
	references?: string[];
	attachments?: ComposeAttachment[];
	/** Existing draft being edited; replaced on save, removed on send. */
	draftId?: string;
	/** Put the caret in the body instead of the recipient field. */
	focusBody?: boolean;
};

type Upload = {
	key: string;
	name: string;
	type: string;
	size: number;
	blobId?: string;
	status: "uploading" | "done" | "error";
};

function RecipientField({
	label,
	value,
	onChange,
	pendingRef,
	autoFocus,
	trailing,
}: {
	label: string;
	value: Address[];
	onChange: (next: Address[]) => void;
	/** Lets the form read text that was typed but not committed yet. */
	pendingRef: React.RefObject<string>;
	autoFocus?: boolean;
	trailing?: React.ReactNode;
}) {
	const [text, setText] = useState("");
	const [invalid, setInvalid] = useState(false);

	const update = (next: string) => {
		setText(next);
		pendingRef.current = next;
		setInvalid(false);
	};

	const commit = (raw: string) => {
		const parts = raw
			.split(/[,;\n]+/)
			.map((part) => part.trim())
			.filter(Boolean);
		if (parts.length === 0) return true;
		const parsed = parts.map(parseAddress);
		const bad = parts.find((_, index) => !parsed[index]);
		if (bad) {
			setInvalid(true);
			toast.error(`“${bad}” is not a valid email address`);
			return false;
		}
		const known = new Set(value.map((address) => address.email.toLowerCase()));
		const added = (parsed as Address[]).filter(
			(address) => !known.has(address.email.toLowerCase()),
		);
		onChange([...value, ...added]);
		update("");
		return true;
	};

	return (
		<div className="border-border flex min-h-10 items-start gap-3 border-b px-5 py-1.5">
			<span className="text-subtle w-12 shrink-0 pt-1.5 text-[13px]">
				{label}
			</span>
			<div className="flex min-w-0 flex-1 flex-wrap items-center gap-1 py-0.5">
				{value.map((address) => (
					<span
						key={address.email}
						title={address.email}
						className="border-border bg-hover flex h-6 max-w-full items-center gap-1 rounded-md border pr-0.5 pl-2 text-[12.5px] max-md:h-8 max-md:pl-2.5 max-md:text-[14px]"
					>
						<span className="truncate">{address.name ?? address.email}</span>
						<button
							type="button"
							aria-label={`Remove ${address.email}`}
							onClick={() =>
								onChange(value.filter((a) => a.email !== address.email))
							}
							className="text-subtle hover:bg-active hover:text-foreground grid size-4 place-items-center rounded max-md:size-7"
						>
							<X className="size-3" />
						</button>
					</span>
				))}
				<input
					autoFocus={autoFocus}
					value={text}
					aria-label={label}
					aria-invalid={invalid}
					onChange={(event) => update(event.target.value)}
					onKeyDown={(event) => {
						if (
							["Enter", ",", ";"].includes(event.key) ||
							(event.key === " " && parseAddress(text))
						) {
							if (text.trim()) {
								event.preventDefault();
								commit(text);
							} else if (event.key !== "Enter") event.preventDefault();
						} else if (event.key === "Backspace" && !text && value.length) {
							onChange(value.slice(0, -1));
						}
					}}
					onBlur={() => commit(text)}
					onPaste={(event) => {
						const pasted = event.clipboardData.getData("text");
						if (/[,;\n]/.test(pasted)) {
							event.preventDefault();
							commit(text + pasted);
						}
					}}
					className={cn(
						"placeholder:text-subtle h-6 min-w-32 flex-1 bg-transparent text-[13px] outline-none max-md:h-8 max-sm:text-[16px]",
						invalid && "text-destructive",
					)}
				/>
			</div>
			{trailing}
		</div>
	);
}

export function Compose({
	init,
	onClose,
}: {
	init: ComposeInit;
	onClose: () => void;
}) {
	const { mailbox } = useApp();
	const queryClient = useQueryClient();
	const mod = useModKey();
	const mailboxId = mailbox?.id ?? "";
	const senders = mailbox
		? [mailbox.email, ...mailbox.aliases.map((alias) => alias.email)]
		: [];

	const [from, setFrom] = useState(senders[0] ?? "");
	const [to, setTo] = useState<Address[]>(init.to ?? []);
	const [cc, setCc] = useState<Address[]>(init.cc ?? []);
	const [bcc, setBcc] = useState<Address[]>(init.bcc ?? []);
	const [showCc, setShowCc] = useState(
		Boolean(init.cc?.length || init.bcc?.length),
	);
	const [subject, setSubject] = useState(init.subject ?? "");
	const [text, setText] = useState(init.text ?? "");
	const [uploads, setUploads] = useState<Upload[]>(
		(init.attachments ?? []).map((a) => ({
			...a,
			key: a.blobId,
			status: "done" as const,
		})),
	);
	const [dirty, setDirty] = useState(false);

	const pendingTo = useRef("");
	const pendingCc = useRef("");
	const pendingBcc = useRef("");
	const bodyRef = useRef<HTMLTextAreaElement>(null);
	const fileRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (!init.focusBody) return;
		const body = bodyRef.current;
		body?.focus();
		body?.setSelectionRange(0, 0);
		if (body) body.scrollTop = 0;
	}, [init.focusBody]);

	const refresh = () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: orpc.mail.threads.key() }),
			queryClient.invalidateQueries({ queryKey: orpc.mail.thread.key() }),
			queryClient.invalidateQueries({ queryKey: orpc.mail.folders.key() }),
		]);

	const send = useMutation(orpc.mail.send.mutationOptions());
	const saveDraft = useMutation(orpc.mail.saveDraft.mutationOptions());
	const destroy = useMutation(orpc.mail.destroy.mutationOptions());

	const touch =
		<T,>(setter: (value: T) => void) =>
		(value: T) => {
			setter(value);
			setDirty(true);
		};

	/** Collects the form, including recipient text that was not committed yet. */
	const collect = () => {
		const withPending = (list: Address[], pending: string) => {
			const extra = pending
				.split(/[,;\n]+/)
				.map((part) => parseAddress(part))
				.filter((address): address is Address => Boolean(address));
			return [...list, ...extra];
		};
		return {
			mailboxId,
			from: from || undefined,
			to: withPending(to, pendingTo.current),
			cc: withPending(cc, pendingCc.current),
			bcc: withPending(bcc, pendingBcc.current),
			subject,
			text,
			inReplyTo: init.inReplyTo,
			references: init.references,
			attachments: uploads
				.filter((upload) => upload.status === "done" && upload.blobId)
				.map((upload) => ({
					blobId: upload.blobId as string,
					name: upload.name,
					type: upload.type,
				})),
			draftId: init.draftId,
		};
	};

	const uploading = uploads.some((upload) => upload.status === "uploading");
	const busy = send.isPending || saveDraft.isPending;

	const submit = () => {
		if (busy) return;
		const email = collect();
		const unparsed = [pendingTo, pendingCc, pendingBcc].some(
			(ref) => ref.current.trim() && !parseAddress(ref.current),
		);
		if (unparsed)
			return void toast.error(
				"One of the recipients is not a valid email address",
			);
		if (email.to.length + email.cc.length + email.bcc.length === 0) {
			return void toast.error("Add at least one recipient");
		}
		if (uploading)
			return void toast.error("Wait for attachments to finish uploading");
		send.mutate(email, {
			onSuccess: async () => {
				toast.success("Message sent");
				onClose();
				await refresh();
			},
			onError: (error) =>
				toast.error(
					error.message === "Input validation failed"
						? "The message could not be sent. Check that every recipient is a valid email address."
						: error.message,
				),
		});
	};

	const close = () => {
		if (busy) return;
		const email = collect();
		const hasContent =
			email.to.length + email.cc.length + email.bcc.length > 0 ||
			subject.trim() ||
			text.trim() ||
			email.attachments.length > 0;
		if (!dirty || !hasContent) return onClose();
		saveDraft.mutate(email, {
			onSuccess: async () => {
				toast("Saved to drafts");
				onClose();
				await refresh();
			},
			onError: (error) => toast.error(`Could not save draft: ${error.message}`),
		});
	};

	const discard = () => {
		if (init.draftId) {
			destroy.mutate(
				{ mailboxId, emailIds: [init.draftId] },
				{ onSettled: () => refresh() },
			);
		}
		onClose();
	};

	const addFiles = (files: FileList | File[]) => {
		for (const file of Array.from(files)) {
			const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
			const type = file.type || "application/octet-stream";
			setUploads((current) => [
				...current,
				{ key, name: file.name, type, size: file.size, status: "uploading" },
			]);
			setDirty(true);
			fetch(`/api/upload/${mailboxId}`, {
				method: "POST",
				headers: { "content-type": type },
				body: file,
			})
				.then(async (response) => {
					if (!response.ok) throw new Error(await response.text());
					const { blobId } = (await response.json()) as { blobId: string };
					setUploads((current) =>
						current.map((u) =>
							u.key === key ? { ...u, blobId, status: "done" } : u,
						),
					);
				})
				.catch(() => {
					setUploads((current) =>
						current.map((u) => (u.key === key ? { ...u, status: "error" } : u)),
					);
					toast.error(`Could not upload ${file.name}`);
				});
		}
	};

	return (
		<Dialog.Root open onOpenChange={(open) => !open && close()}>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
				<Dialog.Popup
					onKeyDown={(event) => {
						if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
							event.preventDefault();
							submit();
						}
					}}
					onDragOver={(event) => event.preventDefault()}
					onDrop={(event) => {
						event.preventDefault();
						if (event.dataTransfer.files.length)
							addFiles(event.dataTransfer.files);
					}}
					className="bg-popover text-popover-foreground shadow-pop fixed top-[8vh] left-1/2 z-50 flex max-h-[84vh] w-[calc(100vw-24px)] max-w-[720px] -translate-x-1/2 flex-col overflow-hidden rounded-xl transition-all duration-150 outline-none data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none"
				>
					<div className="border-border flex h-11 shrink-0 items-center gap-2 border-b pr-3 pl-5">
						<Dialog.Title className="text-[13px] font-medium">
							{init.title ?? "New message"}
						</Dialog.Title>
						<span className="text-subtle">·</span>
						{senders.length > 1 ? (
							<Menu>
								<MenuTrigger className="focus-ring text-muted-foreground hover:bg-hover hover:text-foreground flex h-6 items-center gap-1 rounded-md px-1.5 text-[12.5px] max-md:h-9 max-md:text-[13.5px]">
									{from}
									<ChevronDown className="size-3" />
								</MenuTrigger>
								<MenuContent>
									{senders.map((sender) => (
										<MenuItem
											key={sender}
											onClick={() => touch(setFrom)(sender)}
										>
											{sender}
										</MenuItem>
									))}
								</MenuContent>
							</Menu>
						) : (
							<span className="text-muted-foreground text-[12.5px]">
								{from}
							</span>
						)}
						<Dialog.Close
							aria-label="Close"
							className="focus-ring text-muted-foreground hover:bg-hover hover:text-foreground ml-auto grid size-7 place-items-center rounded-md max-md:size-10"
						>
							<X className="size-4" />
						</Dialog.Close>
					</div>

					<RecipientField
						label="To"
						value={to}
						onChange={touch(setTo)}
						pendingRef={pendingTo}
						autoFocus={!init.focusBody}
						trailing={
							showCc ? null : (
								<button
									type="button"
									onClick={() => setShowCc(true)}
									className="focus-ring text-subtle hover:bg-hover hover:text-foreground mt-1 rounded px-1.5 py-0.5 text-[12px] max-md:mt-0 max-md:px-2 max-md:py-2 max-md:text-[13px]"
								>
									Cc Bcc
								</button>
							)
						}
					/>
					{showCc ? (
						<>
							<RecipientField
								label="Cc"
								value={cc}
								onChange={touch(setCc)}
								pendingRef={pendingCc}
							/>
							<RecipientField
								label="Bcc"
								value={bcc}
								onChange={touch(setBcc)}
								pendingRef={pendingBcc}
							/>
						</>
					) : null}
					<div className="border-border flex h-10 shrink-0 items-center gap-3 border-b px-5">
						<span className="text-subtle w-12 shrink-0 text-[13px]">
							Subject
						</span>
						<input
							value={subject}
							aria-label="Subject"
							onChange={(event) => touch(setSubject)(event.target.value)}
							className="h-full min-w-0 flex-1 bg-transparent text-[13px] font-medium outline-none max-sm:text-[16px]"
						/>
					</div>

					<textarea
						ref={bodyRef}
						value={text}
						aria-label="Message"
						onChange={(event) => touch(setText)(event.target.value)}
						placeholder="Write your message…"
						className="placeholder:text-subtle min-h-[220px] flex-1 resize-none bg-transparent px-5 py-4 text-[14px] leading-relaxed outline-none max-sm:text-[16px]"
					/>

					{uploads.length ? (
						<div className="flex shrink-0 flex-wrap gap-1.5 px-5 pb-3">
							{uploads.map((upload) => (
								<span
									key={upload.key}
									className={cn(
										"border-border bg-hover flex h-7 max-w-60 items-center gap-2 rounded-md border pr-1 pl-2 text-[12.5px]",
										upload.status === "error" &&
											"border-destructive/40 text-destructive",
									)}
								>
									{upload.status === "uploading" ? (
										<Spinner className="size-3" />
									) : (
										<Paperclip className="text-subtle size-3" />
									)}
									<span className="truncate">{upload.name}</span>
									<span className="text-subtle shrink-0">
										{formatBytes(upload.size)}
									</span>
									<button
										type="button"
										aria-label={`Remove ${upload.name}`}
										onClick={() => {
											setUploads((current) =>
												current.filter((u) => u.key !== upload.key),
											);
											setDirty(true);
										}}
										className="text-subtle hover:bg-active hover:text-foreground grid size-5 place-items-center rounded max-md:size-7"
									>
										<X className="size-3" />
									</button>
								</span>
							))}
						</div>
					) : null}

					<div className="border-border flex h-12 shrink-0 items-center gap-1 border-t px-3">
						<input
							ref={fileRef}
							type="file"
							multiple
							hidden
							onChange={(event) => {
								if (event.target.files) addFiles(event.target.files);
								event.target.value = "";
							}}
						/>
						<Tip label="Attach files" side="top">
							<Button
								variant="ghost"
								size="icon"
								aria-label="Attach files"
								onClick={() => fileRef.current?.click()}
							>
								<Paperclip />
							</Button>
						</Tip>
						<Tip label="Discard" side="top">
							<Button
								variant="ghost"
								size="icon"
								aria-label="Discard"
								onClick={discard}
							>
								<Trash2 />
							</Button>
						</Tip>
						<span className="text-subtle ml-auto text-[12px]">
							{saveDraft.isPending ? "Saving draft…" : null}
						</span>
						<Button variant="primary" loading={send.isPending} onClick={submit}>
							Send
							<Kbd className="text-primary-foreground/70 border-black/10 bg-black/10 max-md:hidden">
								{mod} ↵
							</Kbd>
						</Button>
					</div>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

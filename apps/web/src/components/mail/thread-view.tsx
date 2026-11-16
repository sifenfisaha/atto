"use client";

import type { Message, ThreadAction } from "@mail/jmap/mail";
import { cn } from "@mail/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
	Archive,
	ArrowLeft,
	Download,
	Forward,
	ImageOff,
	Inbox,
	MailOpen,
	Paperclip,
	Reply,
	ReplyAll,
	ShieldAlert,
	Star,
	Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";

import {
	displayName,
	formatAddress,
	formatBytes,
	formatFullDate,
	formatListDate,
} from "@/lib/format";
import { buildReply, type ReplyMode } from "@/lib/reply";
import { orpc } from "@/utils/orpc";

import { useApp } from "../app-context";
import { Avatar, Button, EmptyState, Spinner, Tip } from "../ui";
import { EmailFrame, hasRemoteContent } from "./email-frame";

const blobUrl = (
	mailboxId: string,
	blobId: string,
	name: string,
	type: string,
	download = false,
) =>
	`/api/blob/${mailboxId}/${encodeURIComponent(blobId)}/${encodeURIComponent(name)}?type=${encodeURIComponent(type)}${download ? "&download=1" : ""}`;

/** Splits plain text into the written part and the trailing quoted history. */
function splitQuote(text: string) {
	const lines = text.split("\n");
	let start = lines.length;
	while (
		start > 0 &&
		(/^\s*>/.test(lines[start - 1] ?? "") || !(lines[start - 1] ?? "").trim())
	)
		start--;
	if (
		start === lines.length ||
		!lines.slice(start).some((line) => /^\s*>/.test(line))
	) {
		return { body: text, quote: null };
	}
	// Keep the "On … wrote:" line with the quote it introduces.
	if (start > 0 && /wrote:\s*$/.test(lines[start - 1] ?? "")) start--;
	return {
		body: lines.slice(0, start).join("\n").trimEnd(),
		quote: lines.slice(start).join("\n"),
	};
}

function Linkified({ text }: { text: string }) {
	const parts = text.split(/(https?:\/\/[^\s<>"')\]]+)/g);
	return (
		<>
			{parts.map((part, index) =>
				index % 2 === 1 ? (
					// biome-ignore lint/suspicious/noArrayIndexKey: static split of immutable text
					<a
						key={index}
						href={part}
						target="_blank"
						rel="noreferrer noopener"
						className="text-brand hover:underline"
					>
						{part}
					</a>
				) : (
					part
				),
			)}
		</>
	);
}

function PlainBody({ text }: { text: string }) {
	const { body, quote } = splitQuote(text);
	const [showQuote, setShowQuote] = useState(false);
	return (
		<div className="text-[14px] leading-relaxed break-words whitespace-pre-wrap">
			<Linkified text={body} />
			{quote ? (
				<>
					<button
						type="button"
						aria-label={showQuote ? "Hide quoted text" : "Show quoted text"}
						onClick={() => setShowQuote(!showQuote)}
						className="focus-ring border-border bg-hover text-muted-foreground hover:bg-active mt-3 flex h-4 items-center rounded border px-1.5 text-[11px] leading-none tracking-widest"
					>
						•••
					</button>
					{showQuote ? (
						<div className="border-border text-muted-foreground mt-3 border-l-2 pl-3">
							<Linkified text={quote} />
						</div>
					) : null}
				</>
			) : null}
		</div>
	);
}

function MessageCard({
	message,
	mailboxId,
	defaultOpen,
	onReply,
}: {
	message: Message;
	mailboxId: string;
	defaultOpen: boolean;
	onReply: (mode: ReplyMode) => void;
}) {
	const [open, setOpen] = useState(defaultOpen);
	const [allowRemote, setAllowRemote] = useState(false);
	const sender = message.from[0];
	const files = message.attachments.filter((attachment) => !attachment.inline);

	// Point inline images (cid:) at the blobs stored with the message.
	const html = message.html?.replace(
		/cid:([^"'\s)>]+)/gi,
		(match, cid: string) => {
			const part = message.attachments.find(
				(a) => a.cid === cid || a.cid === `<${cid}>`,
			);
			return part
				? blobUrl(mailboxId, part.blobId, part.name, part.type)
				: match;
		},
	);
	const blocked = html ? hasRemoteContent(html) && !allowRemote : false;

	return (
		<article className="border-border border-b last:border-b-0">
			<header className="flex items-start gap-3 px-6 py-4 max-md:px-4">
				<Avatar name={displayName(sender)} seed={sender?.email} size={32} />
				<button
					type="button"
					onClick={(event) => {
						event.stopPropagation();
						setOpen(!open);
					}}
					aria-expanded={open}
					className="focus-ring min-w-0 flex-1 rounded text-left"
				>
					<div className="flex items-baseline gap-2">
						<span className="truncate text-[13.5px] font-medium">
							{displayName(sender)}
						</span>
						{open && sender ? (
							<span className="text-subtle truncate text-[12.5px] max-md:hidden">
								{sender.email}
							</span>
						) : null}
					</div>
					<div className="text-muted-foreground truncate text-[12.5px]">
						{open
							? `to ${[...message.to, ...message.cc].map(displayName).join(", ") || "undisclosed recipients"}`
							: message.preview}
					</div>
				</button>
				<time
					dateTime={message.receivedAt}
					title={formatFullDate(message.receivedAt)}
					className="text-subtle shrink-0 pt-0.5 text-[12px]"
				>
					<span className="max-md:hidden">
						{open
							? formatFullDate(message.receivedAt)
							: formatListDate(message.receivedAt)}
					</span>
					<span className="md:hidden">
						{formatListDate(message.receivedAt)}
					</span>
				</time>
				{open ? (
					<div className="-my-1 flex shrink-0 items-center max-md:hidden">
						<Tip label="Reply" keys="R">
							<Button
								variant="ghost"
								size="icon"
								aria-label="Reply"
								onClick={() => onReply("reply")}
							>
								<Reply />
							</Button>
						</Tip>
						<Tip label="Forward" keys="F">
							<Button
								variant="ghost"
								size="icon"
								aria-label="Forward"
								onClick={() => onReply("forward")}
							>
								<Forward />
							</Button>
						</Tip>
					</div>
				) : null}
			</header>

			{open ? (
				<div className="flex flex-col gap-4 px-6 pb-6 max-md:px-4 md:pl-[68px]">
					{blocked ? (
						<div className="border-border bg-hover text-muted-foreground flex items-center gap-2.5 rounded-md border px-3 py-2 text-[12.5px]">
							<ImageOff className="size-3.5 shrink-0" />
							<span className="min-w-0 flex-1">
								Remote images are hidden to protect your privacy.
							</span>
							<Button size="sm" onClick={() => setAllowRemote(true)}>
								Show images
							</Button>
						</div>
					) : null}
					{html ? (
						<EmailFrame html={html} allowRemote={allowRemote} />
					) : message.text?.trim() ? (
						<PlainBody text={message.text} />
					) : (
						<p className="text-muted-foreground italic">
							This message has no content.
						</p>
					)}
					{files.length ? (
						<div className="flex flex-wrap gap-2">
							{files.map((file) => (
								<a
									key={file.blobId}
									href={blobUrl(
										mailboxId,
										file.blobId,
										file.name,
										file.type,
										true,
									)}
									download={file.name}
									className="focus-ring group/file border-border hover:bg-hover flex h-10 max-w-64 items-center gap-2.5 rounded-md border px-2.5 transition-colors"
								>
									<Paperclip className="text-subtle size-3.5 shrink-0 group-hover/file:hidden" />
									<Download className="text-foreground hidden size-3.5 shrink-0 group-hover/file:block" />
									<span className="min-w-0">
										<span className="block truncate text-[12.5px] leading-tight">
											{file.name}
										</span>
										<span className="text-subtle block text-[11px] leading-tight">
											{formatBytes(file.size)}
										</span>
									</span>
								</a>
							))}
						</div>
					) : null}
				</div>
			) : null}
		</article>
	);
}

export function ThreadView({
	threadId,
	role,
	starred,
	onAction,
	onClose,
}: {
	threadId: string;
	role: string | null;
	starred: boolean;
	onAction: (action: ThreadAction) => void;
	onClose: () => void;
}) {
	const { mailbox, compose } = useApp();
	const mailboxId = mailbox?.id ?? "";
	const query = useQuery(
		orpc.mail.thread.queryOptions({
			input: { mailboxId, threadId },
			enabled: Boolean(mailboxId),
		}),
	);
	const messages = (query.data ?? []).filter((message) => !message.draft);
	const last = messages.at(-1);
	const own = mailbox
		? [mailbox.email, ...mailbox.aliases.map((alias) => alias.email)]
		: [];

	const reply = (message: Message, mode: ReplyMode) =>
		compose(buildReply(message, mode, own));

	// Opening a conversation marks it as read.
	const hasUnread = messages.some((message) => message.unread);
	// biome-ignore lint/correctness/useExhaustiveDependencies: run once per thread that still has unread mail
	useEffect(() => {
		if (hasUnread) onAction("read");
	}, [threadId, hasUnread]);

	// Conversation shortcuts.
	// biome-ignore lint/correctness/useExhaustiveDependencies: handlers read the latest message
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.metaKey || event.ctrlKey || event.altKey || !last) return;
			const target = event.target as HTMLElement;
			if (
				["INPUT", "TEXTAREA"].includes(target.tagName) ||
				document.querySelector('[role="dialog"]')
			)
				return;
			const mode = ({ r: "reply", a: "replyAll", f: "forward" } as const)[
				event.key
			];
			if (mode) {
				event.preventDefault();
				reply(last, mode);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [last?.id]);

	const inTrash = role === "trash";
	const inSpam = role === "junk";

	return (
		<div className="flex h-full min-w-0 flex-col">
			<div className="border-border flex h-11 shrink-0 items-center gap-0.5 border-b px-3 max-md:h-13 max-md:gap-1 max-md:px-2">
				<Tip label="Back to list" keys="Esc">
					<Button
						variant="ghost"
						size="icon"
						aria-label="Back to list"
						onClick={onClose}
						className="lg:hidden"
					>
						<ArrowLeft />
					</Button>
				</Tip>
				{inTrash || inSpam || role === "archive" ? (
					<Tip label="Move to inbox">
						<Button
							variant="ghost"
							size="icon"
							aria-label="Move to inbox"
							onClick={() => onAction("inbox")}
						>
							<Inbox />
						</Button>
					</Tip>
				) : (
					<Tip label="Archive" keys="E">
						<Button
							variant="ghost"
							size="icon"
							aria-label="Archive"
							onClick={() => onAction("archive")}
						>
							<Archive />
						</Button>
					</Tip>
				)}
				<Tip label={inTrash ? "Delete forever" : "Move to trash"} keys="#">
					<Button
						variant="ghost"
						size="icon"
						aria-label={inTrash ? "Delete forever" : "Move to trash"}
						onClick={() => onAction(inTrash ? "delete" : "trash")}
					>
						<Trash2 />
					</Button>
				</Tip>
				{inSpam ? null : (
					<Tip label="Mark as spam" keys="!">
						<Button
							variant="ghost"
							size="icon"
							aria-label="Mark as spam"
							onClick={() => onAction("spam")}
						>
							<ShieldAlert />
						</Button>
					</Tip>
				)}
				<span className="bg-border mx-1 h-4 w-px" />
				<Tip label="Mark as unread" keys="U">
					<Button
						variant="ghost"
						size="icon"
						aria-label="Mark as unread"
						onClick={() => onAction("unread")}
					>
						<MailOpen />
					</Button>
				</Tip>
				<Tip label={starred ? "Remove star" : "Star"} keys="S">
					<Button
						variant="ghost"
						size="icon"
						aria-label={starred ? "Remove star" : "Star"}
						aria-pressed={starred}
						onClick={() => onAction(starred ? "unstar" : "star")}
					>
						<Star className={cn(starred && "fill-warning text-warning")} />
					</Button>
				</Tip>
			</div>

			{query.isPending ? (
				<div className="grid flex-1 place-items-center">
					<Spinner />
				</div>
			) : query.isError ? (
				<EmptyState
					title="Could not load this conversation"
					description={query.error.message}
				/>
			) : messages.length === 0 ? (
				<EmptyState title="This conversation is no longer available" />
			) : (
				<div className="min-h-0 flex-1 overflow-y-auto">
					<div className="mx-auto max-w-[860px]">
						<h1 className="px-6 pt-6 pb-2 text-[19px] leading-snug font-semibold tracking-tight max-md:px-4 max-md:pt-5">
							{last?.subject || "(no subject)"}
						</h1>
						{messages.map((message, index) => (
							<MessageCard
								key={message.id}
								message={message}
								mailboxId={mailboxId}
								defaultOpen={index === messages.length - 1 || message.unread}
								onReply={(mode) => reply(message, mode)}
							/>
						))}
						{last ? (
							<div className="flex flex-wrap gap-2 px-6 py-6 max-md:px-4 md:pl-[68px]">
								<Button onClick={() => reply(last, "reply")}>
									<Reply />
									Reply
								</Button>
								{last.to.length + last.cc.length > 1 ? (
									<Button onClick={() => reply(last, "replyAll")}>
										<ReplyAll />
										Reply all
									</Button>
								) : null}
								<Button onClick={() => reply(last, "forward")}>
									<Forward />
									Forward
								</Button>
							</div>
						) : null}
					</div>
				</div>
			)}
		</div>
	);
}

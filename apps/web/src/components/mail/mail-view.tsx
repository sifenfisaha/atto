"use client";

import type { ThreadAction, ThreadSummary } from "@mail/jmap/mail";
import { cn } from "@mail/ui/lib/utils";
import {
	useInfiniteQuery,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import {
	Archive,
	AtSign,
	Check,
	ListFilter,
	Mail,
	MailOpen,
	Menu as MenuIcon,
	Paperclip,
	Search,
	SquarePen,
	Star,
	Trash2,
	X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { resolveView, SYSTEM_VIEWS } from "@/lib/folders";
import { displayName, formatListDate } from "@/lib/format";
import { orpc } from "@/utils/orpc";

import { isTyping, useApp } from "../app-context";
import { Button, EmptyState, Kbd, Spinner, Tip, useModKey } from "../ui";
import { ThreadView } from "./thread-view";
import { useThreadActions } from "./use-thread-actions";

const PAGE_SIZE = 50;

function Row({
	thread,
	selected,
	checked,
	showRecipients,
	onOpen,
	onCheck,
	onAction,
}: {
	thread: ThreadSummary;
	selected: boolean;
	checked: boolean;
	showRecipients: boolean;
	onOpen: () => void;
	onCheck: () => void;
	onAction: (action: ThreadAction) => void;
}) {
	const people = showRecipients
		? `To: ${thread.to.map(displayName).join(", ") || "(no recipient)"}`
		: thread.participants.map(displayName).join(", ") || "Unknown";

	return (
		// biome-ignore lint/a11y/useSemanticElements: rows hold nested controls, so they cannot be <option>
		<div
			role="option"
			tabIndex={-1}
			aria-selected={selected}
			data-thread={thread.id}
			onClick={onOpen}
			onKeyDown={(event) => event.key === "Enter" && onOpen()}
			className={cn(
				"group border-border relative flex cursor-pointer gap-2.5 border-b py-2.5 pr-4 pl-3 transition-colors duration-75 outline-none",
				selected ? "bg-active" : checked ? "bg-brand/10" : "hover:bg-hover",
			)}
		>
			<div className="flex w-4 shrink-0 justify-center pt-[3px]">
				<button
					type="button"
					aria-pressed={checked}
					aria-label="Select conversation"
					onClick={(event) => {
						event.stopPropagation();
						onCheck();
					}}
					className={cn(
						"focus-ring size-3.5 place-items-center rounded-[4px] border",
						checked
							? "border-brand bg-brand grid text-white"
							: "border-input hidden md:group-hover:grid",
					)}
				>
					{checked ? <Check className="size-2.5" strokeWidth={3} /> : null}
				</button>
				{thread.unread && !checked ? (
					<span className="bg-brand mt-[4px] size-1.5 rounded-full md:group-hover:hidden" />
				) : null}
			</div>

			<div className="min-w-0 flex-1">
				<div className="flex items-baseline gap-2">
					<span
						className={cn(
							"truncate",
							thread.unread
								? "text-foreground font-semibold"
								: "text-foreground/90",
						)}
					>
						{thread.draft ? (
							<span className="text-destructive">Draft</span>
						) : (
							people
						)}
					</span>
					{thread.messageCount > 1 ? (
						<span className="text-subtle shrink-0 text-[11.5px] tabular-nums">
							{thread.messageCount}
						</span>
					) : null}
					<span className="text-subtle ml-auto flex shrink-0 items-center gap-1.5 text-[12px] md:group-hover:invisible">
						{thread.hasAttachment ? <Paperclip className="size-3" /> : null}
						{thread.starred ? (
							<Star className="fill-warning text-warning size-3" />
						) : null}
						<time dateTime={thread.receivedAt}>
							{formatListDate(thread.receivedAt)}
						</time>
					</span>
				</div>
				<div className="truncate text-[12.5px]">
					<span
						className={
							thread.unread ? "text-foreground" : "text-muted-foreground"
						}
					>
						{thread.subject || "(no subject)"}
					</span>
					{thread.preview ? (
						<span className="text-subtle"> — {thread.preview}</span>
					) : null}
				</div>
			</div>

			<div className="border-border bg-popover shadow-pop absolute top-1.5 right-2 hidden items-center rounded-md border p-0.5 md:group-hover:flex">
				{(
					[
						["archive", "Archive", Archive],
						["trash", "Move to trash", Trash2],
						[
							thread.unread ? "read" : "unread",
							thread.unread ? "Mark as read" : "Mark as unread",
							thread.unread ? MailOpen : Mail,
						],
						[
							thread.starred ? "unstar" : "star",
							thread.starred ? "Remove star" : "Star",
							Star,
						],
					] as const
				).map(([action, label, Icon]) => (
					<Tip key={action} label={label} side="top">
						<button
							type="button"
							aria-label={label}
							onClick={(event) => {
								event.stopPropagation();
								onAction(action);
							}}
							className="focus-ring text-muted-foreground hover:bg-hover hover:text-foreground grid size-6 place-items-center rounded"
						>
							<Icon
								className={cn(
									"size-3.5",
									action === "unstar" && "fill-warning text-warning",
								)}
							/>
						</button>
					</Tip>
				))}
			</div>
		</div>
	);
}

function NoSelection() {
	const mod = useModKey();
	const hints = [
		["C", "Compose"],
		["J K", "Next / previous"],
		["E", "Archive"],
		["R", "Reply"],
		["/", "Search"],
		[`${mod} K`, "Command menu"],
	] as const;
	return (
		<div className="hidden h-full flex-1 flex-col items-center justify-center gap-6 lg:flex">
			<div className="border-border bg-hover text-subtle grid size-10 place-items-center rounded-lg border">
				<Mail className="size-[18px]" />
			</div>
			<div className="text-muted-foreground grid grid-cols-[auto_auto] items-center gap-x-4 gap-y-2 text-[12.5px]">
				{hints.map(([keys, label]) => (
					<div key={label} className="contents">
						<span className="flex justify-end gap-1">
							{keys.split(" ").map((key) => (
								<Kbd key={key}>{key}</Kbd>
							))}
						</span>
						<span>{label}</span>
					</div>
				))}
			</div>
		</div>
	);
}

export function MailView({
	slug,
	initialThread,
	initialQuery,
}: {
	slug: string;
	initialThread: string | null;
	initialQuery: string;
}) {
	const {
		mailbox,
		addressesLoading,
		folders,
		foldersLoading,
		compose,
		setSidebarOpen,
	} = useApp();
	const router = useRouter();
	const queryClient = useQueryClient();
	const mailboxId = mailbox?.id ?? "";

	const [selectedId, setSelectedId] = useState<string | null>(initialThread);
	const [search, setSearch] = useState(initialQuery);
	const [query, setQuery] = useState(initialQuery);
	const [unreadOnly, setUnreadOnly] = useState(false);
	const [checked, setChecked] = useState<Set<string>>(new Set());
	const searchRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const sentinelRef = useRef<HTMLDivElement>(null);
	const goPending = useRef(0);

	useEffect(() => {
		const timer = setTimeout(() => setQuery(search.trim()), 250);
		return () => clearTimeout(timer);
	}, [search]);

	const view = resolveView(slug, folders);
	const options = orpc.mail.threads.infiniteOptions({
		input: (position: number) => ({
			mailboxId,
			folderId: view?.folderId,
			starred: view?.starred || undefined,
			unread: unreadOnly || undefined,
			query: query || undefined,
			excludeFolderIds: view?.folderId ? undefined : view?.excludeFolderIds,
			position,
			limit: PAGE_SIZE,
		}),
		initialPageParam: 0,
		getNextPageParam: (last) => {
			const next = last.position + last.threads.length;
			return last.threads.length > 0 && next < last.total ? next : undefined;
		},
		enabled: Boolean(mailboxId && view && !view.empty),
		refetchInterval: 30_000,
	});
	const list = useInfiniteQuery(options);
	const threads = list.data?.pages.flatMap((page) => page.threads) ?? [];
	const total = list.data?.pages[0]?.total ?? 0;
	const selected = threads.find((thread) => thread.id === selectedId);

	const actions = useThreadActions({
		mailboxId,
		listKey: options.queryKey,
		folderId: view?.folderId,
		starredView: view?.starred,
		role: view?.role ?? null,
	});
	const emptyFolder = useMutation(orpc.mail.emptyFolder.mutationOptions());

	/** Selects a conversation and mirrors it in the URL so it can be linked. */
	const select = (id: string | null) => {
		setSelectedId(id);
		const url = new URL(window.location.href);
		if (id) url.searchParams.set("t", id);
		else url.searchParams.delete("t");
		window.history.replaceState(null, "", url);
	};

	const open = async (thread: ThreadSummary) => {
		if (!thread.draft || view?.role !== "drafts") return select(thread.id);
		// Drafts reopen in the composer instead of the reader.
		try {
			const messages = await queryClient.fetchQuery(
				orpc.mail.thread.queryOptions({
					input: { mailboxId, threadId: thread.id },
				}),
			);
			const draft = messages.find((message) => message.id === thread.emailId);
			if (!draft) return;
			compose({
				title: "Draft",
				draftId: draft.id,
				to: draft.to,
				cc: draft.cc,
				bcc: draft.bcc,
				subject: draft.subject,
				text: draft.text ?? "",
				attachments: draft.attachments.map(({ blobId, name, type, size }) => ({
					blobId,
					name,
					type,
					size,
				})),
			});
		} catch {
			toast.error("Could not open this draft");
		}
	};

	const act = (action: ThreadAction, ids?: string[]) => {
		const targets =
			ids ?? (checked.size ? [...checked] : selectedId ? [selectedId] : []);
		if (targets.length === 0) return;
		const moves = ["archive", "inbox", "trash", "spam", "delete"].includes(
			action,
		);
		if (moves && selectedId && targets.includes(selectedId) && view?.folderId) {
			// Keep reading: advance to the neighbouring conversation on wide screens.
			const remaining = threads.filter(
				(thread) => !targets.includes(thread.id) || thread.id === selectedId,
			);
			const index = remaining.findIndex((thread) => thread.id === selectedId);
			const next = remaining[index + 1] ?? remaining[index - 1];
			const wide = window.matchMedia("(min-width: 1024px)").matches;
			select(wide && next && !next.draft ? next.id : null);
		}
		if (moves && checked.size) setChecked(new Set());
		actions.run(action, targets);
	};

	const move = (delta: number) => {
		if (threads.length === 0) return;
		const index = threads.findIndex((thread) => thread.id === selectedId);
		const next =
			threads[
				Math.max(
					0,
					Math.min(threads.length - 1, index === -1 ? 0 : index + delta),
				)
			];
		if (!next || next.draft) return;
		select(next.id);
		listRef.current
			?.querySelector(`[data-thread="${next.id}"]`)
			?.scrollIntoView({ block: "nearest" });
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: the handler reads current state on each key press
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			if (
				event.key === "Escape" &&
				document.activeElement === searchRef.current
			) {
				searchRef.current?.blur();
				return;
			}
			if (isTyping(event)) return;

			// "G then I" style navigation.
			if (Date.now() - goPending.current < 1200) {
				goPending.current = 0;
				const target = SYSTEM_VIEWS.find(
					(v) => v.goKey === event.key.toLowerCase(),
				);
				if (target) {
					event.preventDefault();
					router.push(`/mail/${target.slug}`);
				}
				return;
			}

			const handlers: Record<string, () => void> = {
				g: () => {
					goPending.current = Date.now();
				},
				j: () => move(1),
				ArrowDown: () => move(1),
				k: () => move(-1),
				ArrowUp: () => move(-1),
				Escape: () => (checked.size ? setChecked(new Set()) : select(null)),
				"/": () => searchRef.current?.focus(),
				e: () => act(view?.role === "archive" ? "inbox" : "archive"),
				"#": () => act(view?.role === "trash" ? "delete" : "trash"),
				"!": () => act("spam"),
				u: () => act("unread"),
				s: () => act(selected?.starred ? "unstar" : "star"),
				x: () => {
					if (!selectedId) return;
					const next = new Set(checked);
					if (!next.delete(selectedId)) next.add(selectedId);
					setChecked(next);
				},
			};
			const handler = handlers[event.key];
			if (handler) {
				event.preventDefault();
				handler();
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [threads, selectedId, checked, view?.role]);

	// Load the next page when the end of the list scrolls into view.
	const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
	useEffect(() => {
		const sentinel = sentinelRef.current;
		if (!sentinel || !hasNextPage) return;
		const observer = new IntersectionObserver((entries) => {
			if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage();
		});
		observer.observe(sentinel);
		return () => observer.disconnect();
	}, [hasNextPage, isFetchingNextPage, fetchNextPage]);

	if (addressesLoading || (mailbox && foldersLoading)) {
		return (
			<div className="grid h-full place-items-center">
				<Spinner />
			</div>
		);
	}
	if (!mailbox) {
		return (
			<EmptyState
				icon={<AtSign />}
				title="Create your first address"
				description="Pick a name on your domain, like info@ or hello@, and start sending and receiving mail."
				action={
					<Link href="/addresses?new=1">
						<Button variant="primary">New address</Button>
					</Link>
				}
			/>
		);
	}
	if (!view)
		return (
			<EmptyState
				title="This folder does not exist"
				description="It may have been deleted or renamed."
			/>
		);

	const Icon = view.icon;
	const canEmpty =
		(view.role === "trash" || view.role === "junk") && threads.length > 0;
	const toggleCheck = (id: string) => {
		const next = new Set(checked);
		if (!next.delete(id)) next.add(id);
		setChecked(next);
	};

	return (
		<div className="flex h-full min-w-0">
			<section
				aria-label={view.label}
				className={cn(
					"border-border relative h-full w-full min-w-0 flex-col lg:flex lg:w-[400px] lg:shrink-0 lg:border-r xl:w-[440px]",
					selectedId ? "hidden" : "flex",
				)}
			>
				<header className="border-border flex h-11 shrink-0 items-center gap-2 border-b pr-2 pl-3 max-md:h-13 max-md:pl-2">
					<Button
						variant="ghost"
						size="icon"
						aria-label="Open navigation"
						className="md:hidden"
						onClick={() => setSidebarOpen(true)}
					>
						<MenuIcon />
					</Button>
					<Icon className="text-muted-foreground size-[15px] max-md:hidden" />
					<h1 className="text-[13px] font-medium">{view.label}</h1>
					{total > 0 ? (
						<span className="text-subtle text-[12px] tabular-nums">
							{total}
						</span>
					) : null}
					<div className="ml-auto flex items-center gap-0.5">
						{canEmpty ? (
							<Button
								variant="ghost"
								size="sm"
								loading={emptyFolder.isPending}
								onClick={() => {
									if (!view.folderId) return;
									if (
										!window.confirm(
											`Permanently delete everything in ${view.label}?`,
										)
									)
										return;
									emptyFolder.mutate(
										{ mailboxId, folderId: view.folderId },
										{
											onSuccess: () => toast(`${view.label} emptied`),
											onError: (error) => toast.error(error.message),
											onSettled: () => actions.refresh(),
										},
									);
								}}
							>
								Empty
							</Button>
						) : null}
						<Tip label={unreadOnly ? "Show all" : "Show unread only"}>
							<Button
								variant="ghost"
								size="icon"
								aria-label="Show unread only"
								aria-pressed={unreadOnly}
								onClick={() => setUnreadOnly(!unreadOnly)}
								className={cn(
									unreadOnly &&
										"bg-brand/15 text-brand hover:bg-brand/20 hover:text-brand",
								)}
							>
								<ListFilter />
							</Button>
						</Tip>
					</div>
				</header>

				<div className="border-border flex h-9 shrink-0 items-center gap-2 border-b px-3 max-md:h-11 max-md:px-4">
					<Search className="text-subtle size-3.5 shrink-0" />
					<input
						ref={searchRef}
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						placeholder={`Search ${view.label.toLowerCase()}`}
						aria-label={`Search ${view.label}`}
						className="placeholder:text-subtle h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none max-sm:text-[16px]"
					/>
					{search ? (
						<button
							type="button"
							aria-label="Clear search"
							onClick={() => setSearch("")}
							className="focus-ring text-subtle hover:bg-hover hover:text-foreground grid size-5 place-items-center rounded max-md:size-9"
						>
							<X className="size-3.5" />
						</button>
					) : (
						<Kbd className="max-md:hidden">/</Kbd>
					)}
				</div>

				<div
					ref={listRef}
					role="listbox"
					aria-label="Conversations"
					className="min-h-0 flex-1 overflow-y-auto"
				>
					{view.empty || (list.isSuccess && threads.length === 0) ? (
						<EmptyState
							icon={<Icon />}
							title={
								query
									? "No results"
									: unreadOnly
										? "Nothing unread"
										: `${view.label} is empty`
							}
							description={
								query
									? `Nothing in ${view.label.toLowerCase()} matches “${query}”.`
									: view.role === "inbox" && !unreadOnly
										? "New mail will show up here."
										: undefined
							}
						/>
					) : list.isPending ? (
						<div className="flex flex-col">
							{Array.from({ length: 8 }, (_, index) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
								<div
									key={index}
									className="border-border flex flex-col gap-2 border-b px-9 py-3"
								>
									<div className="bg-hover h-3 w-32 animate-pulse rounded" />
									<div className="bg-hover h-3 w-3/4 animate-pulse rounded" />
								</div>
							))}
						</div>
					) : list.isError ? (
						<EmptyState
							title="Could not load mail"
							description={list.error.message}
							action={<Button onClick={() => list.refetch()}>Try again</Button>}
						/>
					) : (
						<>
							{threads.map((thread) => (
								<Row
									key={thread.id}
									thread={thread}
									selected={thread.id === selectedId}
									checked={checked.has(thread.id)}
									showRecipients={
										view.role === "sent" || view.role === "drafts"
									}
									onOpen={() => open(thread)}
									onCheck={() => toggleCheck(thread.id)}
									onAction={(action) => act(action, [thread.id])}
								/>
							))}
							<div ref={sentinelRef} className="grid h-10 place-items-center">
								{list.isFetchingNextPage ? (
									<Spinner className="size-3.5" />
								) : null}
							</div>
						</>
					)}
				</div>

				{checked.size === 0 ? (
					<Button
						variant="primary"
						aria-label="Compose"
						onClick={() => compose()}
						className="shadow-pop absolute right-4 bottom-4 size-12 rounded-full md:hidden [&_svg]:size-5"
					>
						<SquarePen />
					</Button>
				) : null}

				{checked.size > 0 ? (
					<div className="bg-popover shadow-pop absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-lg py-1 pr-1 pl-3">
						<span className="mr-2 text-[12.5px] whitespace-nowrap">
							{checked.size} selected
						</span>
						<Tip label="Archive" keys="E" side="top">
							<Button
								variant="ghost"
								size="icon"
								aria-label="Archive selected"
								onClick={() => act("archive")}
							>
								<Archive />
							</Button>
						</Tip>
						<Tip label="Move to trash" keys="#" side="top">
							<Button
								variant="ghost"
								size="icon"
								aria-label="Trash selected"
								onClick={() => act("trash")}
							>
								<Trash2 />
							</Button>
						</Tip>
						<Tip label="Mark as read" side="top">
							<Button
								variant="ghost"
								size="icon"
								aria-label="Mark selected as read"
								onClick={() => act("read")}
							>
								<MailOpen />
							</Button>
						</Tip>
						<Tip label="Clear selection" keys="Esc" side="top">
							<Button
								variant="ghost"
								size="icon"
								aria-label="Clear selection"
								onClick={() => setChecked(new Set())}
							>
								<X />
							</Button>
						</Tip>
					</div>
				) : null}
			</section>

			{selectedId ? (
				<div className="h-full min-w-0 flex-1">
					<ThreadView
						key={selectedId}
						threadId={selectedId}
						role={view.role}
						starred={selected?.starred ?? false}
						onAction={(action) =>
							action === "read"
								? actions.run("read", [selectedId], true)
								: act(action, [selectedId])
						}
						onClose={() => select(null)}
					/>
				</div>
			) : (
				<NoSelection />
			)}
		</div>
	);
}

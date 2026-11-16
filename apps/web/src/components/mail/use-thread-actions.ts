"use client";

import type { ThreadAction, ThreadSummary } from "@mail/jmap/mail";
import {
	type InfiniteData,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { orpc } from "@/utils/orpc";

type Page = { threads: ThreadSummary[]; total: number; position: number };

const MOVES: ThreadAction[] = ["archive", "inbox", "trash", "spam", "delete"];

const DONE: Partial<Record<ThreadAction, string>> = {
	archive: "Archived",
	trash: "Moved to trash",
	spam: "Marked as spam",
	inbox: "Moved to inbox",
	delete: "Deleted forever",
};

/**
 * Applies actions to threads with an optimistic update of the visible list,
 * so the interface responds before the mail server does.
 */
export function useThreadActions(options: {
	mailboxId: string;
	/** Query key of the list currently on screen. */
	listKey: readonly unknown[];
	/** Folder being viewed; moves only affect messages inside it. */
	folderId?: string;
	/** In the starred view, removing the star also removes the row. */
	starredView?: boolean;
	role: string | null;
}) {
	const queryClient = useQueryClient();
	const mutation = useMutation(orpc.mail.update.mutationOptions());

	const refresh = () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: orpc.mail.threads.key() }),
			queryClient.invalidateQueries({ queryKey: orpc.mail.thread.key() }),
			queryClient.invalidateQueries({ queryKey: orpc.mail.folders.key() }),
		]);

	const run = (action: ThreadAction, threadIds: string[], quiet = false) => {
		if (threadIds.length === 0 || !options.mailboxId) return;
		const ids = new Set(threadIds);
		const removes =
			(MOVES.includes(action) && Boolean(options.folderId)) ||
			(action === "unstar" && options.starredView);

		const previous = queryClient.getQueryData<InfiniteData<Page>>(
			options.listKey,
		);
		queryClient.setQueryData<InfiniteData<Page>>(options.listKey, (data) => {
			if (!data) return data;
			return {
				...data,
				pages: data.pages.map((page) => ({
					...page,
					threads: removes
						? page.threads.filter((thread) => !ids.has(thread.id))
						: page.threads.map((thread) => {
								if (!ids.has(thread.id)) return thread;
								if (action === "read") return { ...thread, unread: false };
								if (action === "unread") return { ...thread, unread: true };
								if (action === "star") return { ...thread, starred: true };
								if (action === "unstar") return { ...thread, starred: false };
								return thread;
							}),
				})),
			};
		});

		mutation.mutate(
			{
				mailboxId: options.mailboxId,
				threadIds,
				action,
				fromFolderId: options.folderId,
			},
			{
				onSuccess: () => {
					const message = DONE[action];
					if (!message || quiet) return;
					const label =
						threadIds.length > 1 ? `${message} (${threadIds.length})` : message;
					// Offer undo where moving back to the inbox restores the previous state.
					const undoable =
						options.role === "inbox" &&
						(action === "archive" || action === "trash" || action === "spam");
					toast(
						label,
						undoable
							? { action: { label: "Undo", onClick: () => undo(threadIds) } }
							: undefined,
					);
				},
				onError: (error) => {
					queryClient.setQueryData(options.listKey, previous);
					toast.error(error.message);
				},
				onSettled: () => refresh(),
			},
		);
	};

	const undo = (threadIds: string[]) => {
		mutation.mutate(
			{ mailboxId: options.mailboxId, threadIds, action: "inbox" },
			{
				onSettled: () => refresh(),
				onError: (error) => toast.error(error.message),
			},
		);
	};

	return { run, refresh };
}

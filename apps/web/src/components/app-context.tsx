"use client";

import type { Folder } from "@mail/jmap/mail";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState } from "react";

import { orpc } from "@/utils/orpc";

import { CommandMenu } from "./command-menu";
import { Compose, type ComposeInit } from "./compose";

export type MailAddress = {
	id: string;
	email: string;
	displayName: string;
	image: string | null;
	createdAt: Date;
	usedBytes: number;
	aliases: { name: string; domainId: string; email: string }[];
};

export type AppUser = { name: string; email: string; image?: string | null };

export type Workspace = {
	id: string;
	name: string;
	role: "owner" | "admin" | "member";
	plan: {
		name: string;
		label: string;
		maxDomains: number;
		maxAddresses: number;
		storageBytes: number;
	};
	usage: { domains: number; addresses: number };
	/** Suspended by the operator: mail can be read but nothing can be sent or added. */
	suspended: boolean;
	sending: {
		warmingUp: boolean;
		perAddress: number;
		perWorkspace: number;
		sentLastDay: number;
	};
	/** Runs the service itself: can issue invites. */
	isOperator: boolean;
};

type AppState = {
	user: AppUser;
	/** Updates the account's picture after it is changed. */
	setUserImage: (url: string | null) => void;
	workspace: Workspace | null;
	addresses: MailAddress[];
	addressesLoading: boolean;
	/** The address whose mail is being shown. */
	mailbox: MailAddress | null;
	selectMailbox: (id: string) => void;
	folders: Folder[];
	foldersLoading: boolean;
	compose: (init?: ComposeInit) => void;
	openCommand: () => void;
	sidebarOpen: boolean;
	setSidebarOpen: (open: boolean) => void;
};

const AppContext = createContext<AppState | null>(null);

const STORAGE_KEY = "mail:mailbox";

/** True when a keystroke should be left to an input or an open dialog. */
export function isTyping(event: KeyboardEvent) {
	const target = event.target as HTMLElement | null;
	if (!target) return false;
	if (target.isContentEditable) return true;
	if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return true;
	return Boolean(document.querySelector('[role="dialog"], [role="menu"]'));
}

export function AppProvider({
	user: initialUser,
	children,
}: {
	user: AppUser;
	children: React.ReactNode;
}) {
	const [user, setUser] = useState(initialUser);
	const workspaceQuery = useQuery(orpc.workspace.current.queryOptions());
	const addressQuery = useQuery(orpc.addresses.list.queryOptions());
	const addresses = (addressQuery.data ?? []) as MailAddress[];

	const [storedId, setStoredId] = useState<string | null>(null);
	useEffect(() => {
		try {
			setStoredId(localStorage.getItem(STORAGE_KEY));
		} catch {
			// Storage can be unavailable (private mode); fall back to the first address.
		}
	}, []);
	const mailbox =
		addresses.find((a) => a.id === storedId) ?? addresses[0] ?? null;

	const folderQuery = useQuery(
		orpc.mail.folders.queryOptions({
			input: { mailboxId: mailbox?.id ?? "" },
			enabled: Boolean(mailbox),
			refetchInterval: 30_000,
		}),
	);

	const [composeInit, setComposeInit] = useState<ComposeInit | null>(null);
	const [commandOpen, setCommandOpen] = useState(false);
	const [sidebarOpen, setSidebarOpen] = useState(false);

	const selectMailbox = (id: string) => {
		setStoredId(id);
		try {
			localStorage.setItem(STORAGE_KEY, id);
		} catch {
			// Selection still applies for this session.
		}
	};

	const compose = (init?: ComposeInit) => {
		if (!mailbox) return;
		setComposeInit(init ?? {});
	};

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
				event.preventDefault();
				setCommandOpen((open) => !open);
				return;
			}
			if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event))
				return;
			if (event.key === "c" && mailbox) {
				event.preventDefault();
				setComposeInit({});
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [mailbox]);

	return (
		<AppContext.Provider
			value={{
				user,
				setUserImage: (image) => setUser((current) => ({ ...current, image })),
				workspace: (workspaceQuery.data as Workspace | undefined) ?? null,
				addresses,
				addressesLoading: addressQuery.isPending,
				mailbox,
				selectMailbox,
				folders: folderQuery.data ?? [],
				foldersLoading: Boolean(mailbox) && folderQuery.isPending,
				compose,
				openCommand: () => setCommandOpen(true),
				sidebarOpen,
				setSidebarOpen,
			}}
		>
			{children}
			<CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
			{composeInit && mailbox ? (
				<Compose
					key={composeInit.draftId ?? "new"}
					init={composeInit}
					onClose={() => setComposeInit(null)}
				/>
			) : null}
		</AppContext.Provider>
	);
}

export function useApp() {
	const context = useContext(AppContext);
	if (!context) throw new Error("useApp must be used inside AppProvider");
	return context;
}

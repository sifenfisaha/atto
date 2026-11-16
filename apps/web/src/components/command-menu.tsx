"use client";

import { Dialog } from "@base-ui/react/dialog";
import { cn } from "@mail/ui/lib/utils";
import {
	AtSign,
	Globe,
	LogOut,
	type LucideIcon,
	Moon,
	Plus,
	Search,
	SquarePen,
	Sun,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";

import { authClient } from "@/lib/auth-client";
import { customFolders, folderSlug, SYSTEM_VIEWS } from "@/lib/folders";

import { useApp } from "./app-context";
import { Avatar, Kbd } from "./ui";

type Command = {
	id: string;
	group: string;
	label: string;
	icon?: LucideIcon;
	leading?: React.ReactNode;
	keys?: string;
	keywords?: string;
	run: () => void;
};

export function CommandMenu({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { addresses, mailbox, selectMailbox, folders, compose } = useApp();
	const router = useRouter();
	const { resolvedTheme, setTheme } = useTheme();
	const [query, setQuery] = useState("");
	const [cursor, setCursor] = useState(0);
	const listRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (open) {
			setQuery("");
			setCursor(0);
		}
	}, [open]);

	const go = (path: string) => () => router.push(path);
	const commands: Command[] = [
		...(mailbox
			? [
					{
						id: "compose",
						group: "Mail",
						label: "Compose new message",
						icon: SquarePen,
						keys: "C",
						run: () => compose(),
					},
				]
			: []),
		...SYSTEM_VIEWS.map((view) => ({
			id: `go-${view.slug}`,
			group: "Go to",
			label: view.label,
			icon: view.icon,
			keys: view.goKey ? `G ${view.goKey.toUpperCase()}` : undefined,
			run: go(`/mail/${view.slug}`),
		})),
		...customFolders(folders).map((folder) => ({
			id: `go-${folder.id}`,
			group: "Go to",
			label: folder.name,
			keywords: "folder",
			run: go(`/mail/${folderSlug(folder)}`),
		})),
		...addresses
			.filter((address) => address.id !== mailbox?.id)
			.map((address) => ({
				id: `switch-${address.id}`,
				group: "Switch address",
				label: address.email,
				leading: (
					<Avatar
						name={address.displayName}
						seed={address.email}
						src={address.image}
						size={16}
						className="rounded-[4px]"
					/>
				),
				run: () => {
					selectMailbox(address.id);
					router.push("/mail/inbox");
				},
			})),
		{
			id: "new-address",
			group: "Manage",
			label: "New address",
			icon: Plus,
			run: go("/addresses?new=1"),
		},
		{
			id: "addresses",
			group: "Manage",
			label: "Addresses",
			icon: AtSign,
			run: go("/addresses"),
		},
		{
			id: "domains",
			group: "Manage",
			label: "Domains and DNS",
			icon: Globe,
			run: go("/domains"),
		},
		{
			id: "theme",
			group: "Preferences",
			label:
				resolvedTheme === "dark"
					? "Switch to light theme"
					: "Switch to dark theme",
			icon: resolvedTheme === "dark" ? Sun : Moon,
			keywords: "appearance dark light mode",
			run: () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
		},
		{
			id: "sign-out",
			group: "Preferences",
			label: "Sign out",
			icon: LogOut,
			keywords: "log out",
			run: () =>
				authClient.signOut({
					fetchOptions: { onSuccess: () => router.push("/login") },
				}),
		},
	];

	const needle = query.trim().toLowerCase();
	const matches = needle
		? commands.filter((command) =>
				`${command.label} ${command.group} ${command.keywords ?? ""}`
					.toLowerCase()
					.includes(needle),
			)
		: commands;
	// Matching commands come first; searching mail is always the last option.
	const results: Command[] =
		needle && mailbox
			? [
					...matches,
					{
						id: "search",
						group: "Search",
						label: `Search mail for “${query.trim()}”`,
						icon: Search,
						run: go(`/mail/all?q=${encodeURIComponent(query.trim())}`),
					},
				]
			: matches;
	const active = Math.min(cursor, Math.max(results.length - 1, 0));

	const execute = (command: Command | undefined) => {
		if (!command) return;
		onOpenChange(false);
		command.run();
	};

	useEffect(() => {
		listRef.current
			?.querySelector(`[data-index="${active}"]`)
			?.scrollIntoView({ block: "nearest" });
	}, [active]);

	let lastGroup = "";
	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
				<Dialog.Popup
					aria-label="Command menu"
					className="bg-popover text-popover-foreground shadow-pop fixed top-[14vh] left-1/2 z-50 flex max-h-[min(460px,70vh)] w-[calc(100vw-32px)] max-w-[600px] -translate-x-1/2 flex-col overflow-hidden rounded-xl transition-all duration-150 outline-none data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0"
				>
					<Dialog.Title className="sr-only">Command menu</Dialog.Title>
					<input
						autoFocus
						value={query}
						onChange={(event) => {
							setQuery(event.target.value);
							setCursor(0);
						}}
						onKeyDown={(event) => {
							if (event.key === "ArrowDown") {
								event.preventDefault();
								setCursor(Math.min(active + 1, results.length - 1));
							} else if (event.key === "ArrowUp") {
								event.preventDefault();
								setCursor(Math.max(active - 1, 0));
							} else if (event.key === "Enter") {
								event.preventDefault();
								execute(results[active]);
							}
						}}
						placeholder="Type a command or search mail…"
						className="border-border placeholder:text-subtle h-12 shrink-0 border-b bg-transparent px-4 text-[15px] outline-none"
					/>
					<div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-1.5">
						{results.length === 0 ? (
							<p className="text-muted-foreground px-3 py-8 text-center">
								No matching commands
							</p>
						) : (
							results.map((command, index) => {
								const heading =
									command.group !== lastGroup ? command.group : null;
								lastGroup = command.group;
								const Icon = command.icon;
								return (
									<div key={command.id}>
										{heading ? (
											<div className="text-subtle px-2.5 pt-2.5 pb-1 text-[11.5px] font-medium">
												{heading}
											</div>
										) : null}
										<button
											type="button"
											data-index={index}
											onMouseMove={() => setCursor(index)}
											onClick={() => execute(command)}
											className={cn(
												"flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-left text-[13px] outline-none",
												index === active && "bg-hover",
											)}
										>
											{command.leading ??
												(Icon ? (
													<Icon className="text-muted-foreground size-[15px] shrink-0" />
												) : (
													<span className="size-[15px]" />
												))}
											<span className="min-w-0 flex-1 truncate">
												{command.label}
											</span>
											{command.keys ? (
												<span className="flex gap-1">
													{command.keys.split(" ").map((key) => (
														<Kbd key={key}>{key}</Kbd>
													))}
												</span>
											) : null}
										</button>
									</div>
								);
							})
						)}
					</div>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

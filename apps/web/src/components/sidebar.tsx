"use client";

import { cn } from "@mail/ui/lib/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	AtSign,
	Check,
	ChevronsUpDown,
	CircleUser,
	Folder as FolderIcon,
	Globe,
	LogOut,
	type LucideIcon,
	Moon,
	Plus,
	Search,
	ShieldCheck,
	SquarePen,
	Sun,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";
import { customFolders, folderSlug, SYSTEM_VIEWS } from "@/lib/folders";
import { orpc } from "@/utils/orpc";

import { useApp } from "./app-context";
import { AvatarEditor } from "./avatar-editor";
import {
	Avatar,
	Button,
	Field,
	Input,
	Kbd,
	Menu,
	MenuContent,
	MenuItem,
	MenuLabel,
	MenuSeparator,
	MenuTrigger,
	Modal,
	ModalBody,
	ModalFooter,
	Tip,
	useModKey,
} from "./ui";

function NavItem({
	href,
	icon: Icon,
	label,
	count,
	active,
	onNavigate,
}: {
	href: string;
	icon: LucideIcon;
	label: string;
	count?: number;
	active: boolean;
	onNavigate: () => void;
}) {
	return (
		<Link
			href={href}
			onClick={onNavigate}
			aria-current={active ? "page" : undefined}
			className={cn(
				"focus-ring group flex h-7 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors duration-100 max-md:h-10 max-md:gap-3 max-md:px-2.5 max-md:text-[14.5px]",
				active
					? "bg-active text-foreground font-medium"
					: "text-muted-foreground hover:bg-hover hover:text-foreground",
			)}
		>
			<Icon
				className={cn(
					"size-[15px] shrink-0",
					active
						? "text-foreground"
						: "text-subtle group-hover:text-muted-foreground",
				)}
			/>
			<span className="min-w-0 flex-1 truncate">{label}</span>
			{count ? (
				<span className="text-subtle text-[11.5px] tabular-nums">{count}</span>
			) : null}
		</Link>
	);
}

function NewFolderDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { mailbox } = useApp();
	const queryClient = useQueryClient();
	const [name, setName] = useState("");
	const create = useMutation(
		orpc.mail.createFolder.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: orpc.mail.folders.key(),
				});
				setName("");
				onOpenChange(false);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<Modal open={open} onOpenChange={onOpenChange} title="New folder">
			<form
				onSubmit={(event) => {
					event.preventDefault();
					if (mailbox && name.trim())
						create.mutate({ mailboxId: mailbox.id, name });
				}}
			>
				<ModalBody>
					<Field label="Name">
						<Input
							autoFocus
							value={name}
							onChange={(e) => setName(e.target.value)}
							placeholder="Receipts"
						/>
					</Field>
				</ModalBody>
				<ModalFooter>
					<Button variant="ghost" onClick={() => onOpenChange(false)}>
						Cancel
					</Button>
					<Button
						type="submit"
						variant="primary"
						loading={create.isPending}
						disabled={!name.trim()}
					>
						Create folder
					</Button>
				</ModalFooter>
			</form>
		</Modal>
	);
}

export function Sidebar({ className }: { className?: string }) {
	const {
		user,
		setUserImage,
		workspace,
		addresses,
		mailbox,
		selectMailbox,
		folders,
		compose,
		openCommand,
		setSidebarOpen,
	} = useApp();
	const pathname = usePathname();
	const router = useRouter();
	const { resolvedTheme, setTheme } = useTheme();
	const [newFolder, setNewFolder] = useState(false);
	const [editingPicture, setEditingPicture] = useState(false);
	const mod = useModKey();
	const close = () => setSidebarOpen(false);

	const countFor = (role?: string) => {
		const folder = role ? folders.find((f) => f.role === role) : undefined;
		if (!folder) return undefined;
		// Drafts show how many exist; everything else shows what is unread.
		return role === "drafts"
			? folder.totalEmails
			: role === "inbox" || role === "junk"
				? folder.unreadEmails
				: undefined;
	};

	return (
		<aside
			className={cn(
				"flex w-60 shrink-0 flex-col gap-4 px-2 pt-3 pb-2",
				className,
			)}
		>
			<div className="flex items-center gap-1">
				<Menu>
					<MenuTrigger className="focus-ring hover:bg-hover data-popup-open:bg-hover flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-left max-md:h-10">
						<Avatar
							name={mailbox?.displayName ?? user.name}
							seed={mailbox?.email ?? user.email}
							src={mailbox ? mailbox.image : user.image}
							size={20}
							className="rounded-[5px]"
						/>
						<span className="min-w-0 flex-1 truncate text-[13px] font-medium">
							{mailbox?.email ?? "No address yet"}
						</span>
						<ChevronsUpDown className="text-subtle size-3.5 shrink-0" />
					</MenuTrigger>
					<MenuContent className="w-64">
						<MenuLabel>Addresses</MenuLabel>
						{addresses.map((address) => (
							<MenuItem
								key={address.id}
								onClick={() => {
									selectMailbox(address.id);
									router.push("/mail/inbox");
								}}
							>
								<Avatar
									name={address.displayName}
									seed={address.email}
									src={address.image}
									size={18}
									className="rounded-[5px]"
								/>
								<span className="min-w-0 flex-1 truncate">{address.email}</span>
								{address.id === mailbox?.id ? <Check /> : null}
							</MenuItem>
						))}
						{addresses.length ? <MenuSeparator /> : null}
						<MenuItem onClick={() => router.push("/addresses?new=1")}>
							<Plus />
							New address
						</MenuItem>
					</MenuContent>
				</Menu>
				<Tip label="Compose" keys="C">
					<Button
						variant="secondary"
						size="icon"
						aria-label="Compose"
						disabled={!mailbox}
						onClick={() => {
							close();
							compose();
						}}
					>
						<SquarePen />
					</Button>
				</Tip>
			</div>

			<button
				type="button"
				onClick={() => {
					close();
					openCommand();
				}}
				className="focus-ring border-border text-subtle hover:bg-hover hover:text-muted-foreground flex h-7 items-center gap-2.5 rounded-md border px-2 text-[13px] transition-colors max-md:h-10"
			>
				<Search className="size-[15px]" />
				<span className="flex-1 text-left">Search</span>
				<Kbd className="max-md:hidden">{mod} K</Kbd>
			</button>

			<nav className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
				<div className="flex flex-col gap-px">
					{SYSTEM_VIEWS.map((view) => (
						<NavItem
							key={view.slug}
							href={`/mail/${view.slug}`}
							icon={view.icon}
							label={view.label}
							count={countFor(view.role)}
							active={pathname === `/mail/${view.slug}`}
							onNavigate={close}
						/>
					))}
				</div>

				<div className="flex flex-col gap-px">
					<div className="flex h-7 items-center justify-between pr-1 pl-2">
						<span className="text-subtle text-[11.5px] font-medium">
							Folders
						</span>
						<Tip label="New folder">
							<button
								type="button"
								aria-label="New folder"
								disabled={!mailbox}
								onClick={() => setNewFolder(true)}
								className="focus-ring text-subtle hover:bg-hover hover:text-foreground grid size-5 place-items-center rounded disabled:opacity-50 max-md:size-9"
							>
								<Plus className="size-3.5" />
							</button>
						</Tip>
					</div>
					{customFolders(folders).map((folder) => (
						<NavItem
							key={folder.id}
							href={`/mail/${folderSlug(folder)}`}
							icon={FolderIcon}
							label={folder.name}
							count={folder.unreadEmails}
							active={pathname === `/mail/${folderSlug(folder)}`}
							onNavigate={close}
						/>
					))}
				</div>

				<div className="mt-auto flex flex-col gap-px">
					<span className="text-subtle flex h-7 items-center px-2 text-[11.5px] font-medium">
						Manage
					</span>
					<NavItem
						href="/addresses"
						icon={AtSign}
						label="Addresses"
						active={pathname === "/addresses"}
						onNavigate={close}
					/>
					<NavItem
						href="/domains"
						icon={Globe}
						label="Domains"
						active={pathname === "/domains"}
						onNavigate={close}
					/>
					{workspace?.isOperator ? (
						<NavItem
							href="/admin"
							icon={ShieldCheck}
							label="Operator"
							active={pathname === "/admin"}
							onNavigate={close}
						/>
					) : null}
				</div>
			</nav>

			<Menu>
				<MenuTrigger className="focus-ring hover:bg-hover data-popup-open:bg-hover flex h-10 items-center gap-2 rounded-md px-1.5 text-left max-md:h-12">
					<Avatar
						name={user.name}
						seed={user.email}
						src={user.image}
						size={22}
					/>
					<span className="min-w-0 flex-1">
						<span className="block truncate text-[12.5px] leading-tight">
							{user.name}
						</span>
						{workspace ? (
							<span className="text-subtle block truncate text-[11.5px] leading-tight">
								{workspace.name}
							</span>
						) : null}
					</span>
				</MenuTrigger>
				<MenuContent side="top" className="w-56">
					<MenuLabel>{user.email}</MenuLabel>
					<MenuItem onClick={() => setEditingPicture(true)}>
						<CircleUser />
						Profile picture
					</MenuItem>
					<MenuItem
						onClick={() =>
							setTheme(resolvedTheme === "dark" ? "light" : "dark")
						}
					>
						{resolvedTheme === "dark" ? <Sun /> : <Moon />}
						{resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
					</MenuItem>
					<MenuSeparator />
					<MenuItem
						onClick={() =>
							authClient.signOut({
								fetchOptions: { onSuccess: () => router.push("/login") },
							})
						}
					>
						<LogOut />
						Sign out
					</MenuItem>
				</MenuContent>
			</Menu>

			<NewFolderDialog open={newFolder} onOpenChange={setNewFolder} />
			<AvatarEditor
				open={editingPicture}
				onOpenChange={setEditingPicture}
				target={{ kind: "user" }}
				name={user.name}
				seed={user.email}
				current={user.image ?? null}
				onChanged={setUserImage}
			/>
		</aside>
	);
}

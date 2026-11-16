import type { Folder } from "@mail/jmap/mail";
import {
	Archive,
	FileText,
	Folder as FolderIcon,
	Inbox,
	type LucideIcon,
	Mails,
	Send,
	ShieldAlert,
	Star,
	Trash2,
} from "lucide-react";

export type SystemView = {
	slug: string;
	label: string;
	icon: LucideIcon;
	/** JMAP mailbox role backing this view, when it maps to one folder. */
	role?: string;
	/** Second key of the "G then …" navigation shortcut. */
	goKey?: string;
};

export const SYSTEM_VIEWS: SystemView[] = [
	{ slug: "inbox", label: "Inbox", icon: Inbox, role: "inbox", goKey: "i" },
	{ slug: "starred", label: "Starred", icon: Star, goKey: "s" },
	{
		slug: "drafts",
		label: "Drafts",
		icon: FileText,
		role: "drafts",
		goKey: "d",
	},
	{ slug: "sent", label: "Sent", icon: Send, role: "sent", goKey: "t" },
	{
		slug: "archive",
		label: "Archive",
		icon: Archive,
		role: "archive",
		goKey: "e",
	},
	{ slug: "spam", label: "Spam", icon: ShieldAlert, role: "junk" },
	{ slug: "trash", label: "Trash", icon: Trash2, role: "trash" },
	{ slug: "all", label: "All mail", icon: Mails, goKey: "a" },
];

const SYSTEM_ROLES = new Set(
	SYSTEM_VIEWS.map((view) => view.role).filter(Boolean),
);

export const customFolders = (folders: Folder[]) =>
	folders
		.filter((folder) => !folder.role || !SYSTEM_ROLES.has(folder.role))
		.sort((a, b) => a.name.localeCompare(b.name));

export const folderSlug = (folder: Folder) => `f-${folder.id}`;

export type ResolvedView = {
	slug: string;
	label: string;
	icon: LucideIcon;
	role: string | null;
	/** Folder to list; undefined for cross-folder views. */
	folderId?: string;
	starred?: boolean;
	excludeFolderIds?: string[];
	/** The backing folder does not exist yet (e.g. Archive before first use). */
	empty: boolean;
	custom: boolean;
};

export function resolveView(
	slug: string,
	folders: Folder[],
): ResolvedView | null {
	const byRole = (role: string) =>
		folders.find((folder) => folder.role === role)?.id;

	if (slug.startsWith("f-")) {
		const folder = folders.find((f) => f.id === slug.slice(2));
		if (!folder) return null;
		return {
			slug,
			label: folder.name,
			icon: FolderIcon,
			role: folder.role,
			folderId: folder.id,
			empty: false,
			custom: true,
		};
	}

	const view = SYSTEM_VIEWS.find((v) => v.slug === slug);
	if (!view) return null;
	const base = {
		slug,
		label: view.label,
		icon: view.icon,
		role: view.role ?? null,
		custom: false,
	};
	if (view.role) {
		const folderId = byRole(view.role);
		return { ...base, folderId, empty: !folderId };
	}
	const hidden = [byRole("trash"), byRole("junk")].filter(Boolean) as string[];
	return {
		...base,
		starred: slug === "starred",
		excludeFolderIds: hidden,
		empty: false,
	};
}

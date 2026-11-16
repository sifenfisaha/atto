import {
	Archive,
	FileText,
	Inbox,
	Paperclip,
	Reply,
	Search,
	Send,
	Star,
	Trash2,
} from "lucide-react";

/**
 * A static picture of the inbox, drawn with the app's own tokens so the
 * landing page always shows what the product really looks like.
 */
const FOLDERS = [
	{ icon: Inbox, label: "Inbox", count: 3, active: true },
	{ icon: Star, label: "Starred" },
	{ icon: FileText, label: "Drafts", count: 1 },
	{ icon: Send, label: "Sent" },
	{ icon: Archive, label: "Archive" },
	{ icon: Trash2, label: "Trash" },
];

const THREADS = [
	{
		from: "Maya Okafor",
		subject: "Contract for the spring launch",
		preview: "Signed copy attached. Two small notes on section 4…",
		time: "9:41",
		unread: true,
		selected: true,
		clip: true,
	},
	{
		from: "Daniel Reyes",
		subject: "Re: Invoice 2041",
		preview: "Paid this morning, thanks for the quick turnaround.",
		time: "9:12",
		unread: true,
	},
	{
		from: "Studio North",
		subject: "Your proofs are ready",
		preview: "Have a look and tell us which direction you prefer.",
		time: "8:30",
		unread: true,
	},
	{
		from: "Lena Fischer",
		subject: "Thursday works",
		preview: "See you at 1. I will bring the samples.",
		time: "Tue",
	},
	{
		from: "Billing",
		subject: "Receipt for November",
		preview: "Thanks for your payment. Nothing else is needed.",
		time: "Mon",
	},
];

export function InboxPreview() {
	return (
		<div
			aria-hidden
			className="border-border bg-background pointer-events-none flex overflow-hidden rounded-xl border text-left text-[12.5px] shadow-[0_40px_120px_-20px_rgb(0_0_0/0.55)] select-none"
		>
			{/* Sidebar */}
			<div className="hidden w-[190px] shrink-0 flex-col gap-3 p-2 pt-3 sm:flex">
				<div className="flex items-center gap-2 px-1.5">
					<span className="bg-brand/25 text-brand grid size-5 place-items-center rounded-[5px] text-[9px] font-semibold">
						HS
					</span>
					<span className="truncate font-medium">hello@studio.co</span>
				</div>
				<div className="border-border text-subtle flex h-7 items-center gap-2 rounded-md border px-2">
					<Search className="size-3.5" />
					Search
					<span className="border-border bg-hover ml-auto rounded border px-1 text-[10px]">
						⌘K
					</span>
				</div>
				<div className="flex flex-col gap-px">
					{FOLDERS.map(({ icon: Icon, label, count, active }) => (
						<div
							key={label}
							className={`flex h-7 items-center gap-2.5 rounded-md px-2 ${active ? "bg-active text-foreground font-medium" : "text-muted-foreground"}`}
						>
							<Icon className="text-subtle size-[14px]" />
							<span className="flex-1">{label}</span>
							{count ? (
								<span className="text-subtle text-[11px]">{count}</span>
							) : null}
						</div>
					))}
				</div>
			</div>

			{/* Panel */}
			<div className="border-border bg-panel m-0 flex min-w-0 flex-1 sm:my-2 sm:mr-2 sm:rounded-lg sm:border">
				<div className="border-border w-full min-w-0 shrink-0 md:w-[330px] md:border-r">
					<div className="border-border flex h-10 items-center gap-2 border-b px-3">
						<Inbox className="text-muted-foreground size-[14px]" />
						<span className="font-medium">Inbox</span>
						<span className="text-subtle text-[11.5px]">5</span>
					</div>
					{THREADS.map((thread) => (
						<div
							key={thread.subject}
							className={`border-border flex gap-2.5 border-b py-2.5 pr-3 pl-3 ${thread.selected ? "bg-active" : ""}`}
						>
							<span className="flex w-2 shrink-0 justify-center pt-[6px]">
								{thread.unread ? (
									<span className="bg-brand size-1.5 rounded-full" />
								) : null}
							</span>
							<div className="min-w-0 flex-1">
								<div className="flex items-baseline gap-2">
									<span
										className={`truncate ${thread.unread ? "font-semibold" : "text-foreground/85"}`}
									>
										{thread.from}
									</span>
									<span className="text-subtle ml-auto flex shrink-0 items-center gap-1 text-[11.5px]">
										{thread.clip ? <Paperclip className="size-3" /> : null}
										{thread.time}
									</span>
								</div>
								<div className="truncate text-[12px]">
									<span
										className={
											thread.unread
												? "text-foreground"
												: "text-muted-foreground"
										}
									>
										{thread.subject}
									</span>
									<span className="text-subtle"> — {thread.preview}</span>
								</div>
							</div>
						</div>
					))}
				</div>

				<div className="hidden min-w-0 flex-1 flex-col md:flex">
					<div className="border-border text-muted-foreground flex h-10 items-center gap-3 border-b px-4">
						<Archive className="size-[14px]" />
						<Trash2 className="size-[14px]" />
						<Star className="size-[14px]" />
					</div>
					<div className="flex flex-col gap-4 p-6">
						<h3 className="text-[16px] font-semibold tracking-tight">
							Contract for the spring launch
						</h3>
						<div className="flex items-center gap-3">
							<span className="grid size-8 place-items-center rounded-full bg-[oklch(0.62_0.11_160/0.22)] text-[11px] font-semibold text-[oklch(0.78_0.1_160)]">
								MO
							</span>
							<div className="min-w-0">
								<div className="font-medium">Maya Okafor</div>
								<div className="text-muted-foreground text-[12px]">
									to hello@studio.co
								</div>
							</div>
							<span className="text-subtle ml-auto text-[11.5px]">
								Today, 9:41
							</span>
						</div>
						<p className="text-foreground/90 max-w-[46ch] text-[13px] leading-relaxed">
							Hi, the signed copy is attached. Two small notes on section 4,
							both about delivery dates. Happy to talk them through whenever
							suits you.
						</p>
						<div className="border-border flex h-9 w-fit items-center gap-2.5 rounded-md border px-2.5">
							<Paperclip className="text-subtle size-3.5" />
							<span>contract-signed.pdf</span>
							<span className="text-subtle text-[11px]">184 KB</span>
						</div>
						<div className="border-border bg-hover flex h-8 w-fit items-center gap-2 rounded-md border px-3 font-medium">
							<Reply className="size-3.5" />
							Reply
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}

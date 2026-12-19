"use client";

import { cn } from "@mail/ui/lib/utils";
import { Check, Copy, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";
import { useReducedMotion } from "./motion";

export type RecordStatus = "verified" | "mismatch" | "missing" | "unknown";

export type RecordRowData = {
	type: string;
	/** The name as the DNS host wants it typed; empty for a blank apex. */
	host: string;
	/** The fully qualified name, for the tooltip. */
	name: string;
	value: string;
	priority: number | null;
	purpose?: string | null;
	status?: RecordStatus;
	/** What public DNS holds at the name for this kind of record, ours included. */
	found?: string[];
};

/** How a DNS host writes the zone apex in its name field: "@", or blank. */
export type Apex = "@" | "";

/** A record's name the way the DNS host wants it typed. */
export const hostAs = (host: string, apex: Apex = "@") =>
	host === "@" || host === "" ? apex : host;

/** Records from the server as rows, named the way the DNS host writes them. */
export function recordRows(
	records: RecordRowData[],
	apex?: Apex,
): RecordRowData[] {
	return records.map((record) => ({
		...record,
		host: hostAs(record.host, apex),
	}));
}

/** Compares DNS values the way the check does. */
const normalize = (value: string) =>
	value.replace(/\s+/g, " ").trim().replace(/\.$/, "").toLowerCase();

/** Values found where a record belongs that are not ours, and must go. */
export function otherValues(record: { value: string; found?: string[] }) {
	const ours = normalize(record.value);
	return (record.found ?? []).filter((value) => normalize(value) !== ours);
}

const STATUS: Record<
	RecordStatus,
	{ label: string; className: string; dot: string }
> = {
	verified: {
		label: "Found",
		className: "bg-success/12 text-success",
		dot: "bg-success",
	},
	mismatch: {
		label: "Wrong value",
		className: "bg-destructive/12 text-destructive",
		dot: "bg-destructive",
	},
	missing: {
		label: "Waiting",
		className: "bg-hover text-muted-foreground",
		dot: "bg-subtle",
	},
	unknown: {
		label: "Not checked",
		className: "bg-hover text-muted-foreground",
		dot: "bg-subtle",
	},
};

export function CopyValue({
	value,
	label,
	className,
}: {
	value: string;
	label: string;
	className?: string;
}) {
	const [copied, setCopied] = useState(false);
	return (
		<button
			type="button"
			aria-label={copied ? `${label} copied` : `Copy ${label}`}
			title={copied ? "Copied" : `Copy ${label}`}
			onClick={async () => {
				try {
					await navigator.clipboard.writeText(value);
					setCopied(true);
					setTimeout(() => setCopied(false), 1500);
				} catch {
					toast.error("Could not copy to the clipboard");
				}
			}}
			className={cn(
				"focus-ring text-muted-foreground hover:bg-hover hover:text-foreground grid size-8 shrink-0 place-items-center rounded-md transition-colors",
				className,
			)}
		>
			{copied ? (
				<Check className="text-success size-3.5" strokeWidth={2.5} />
			) : (
				<Copy className="size-3.5" />
			)}
		</button>
	);
}

export function StatusPill({
	status,
	checking,
}: {
	status: RecordStatus;
	checking?: boolean;
}) {
	const reduce = useReducedMotion();
	const tone = STATUS[status];
	return (
		<span className="relative inline-flex">
			<AnimatePresence mode="popLayout" initial={false}>
				<motion.span
					key={status}
					initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
					animate={{ opacity: 1, scale: 1 }}
					exit={{ opacity: 0, scale: 0.9 }}
					transition={{ type: "spring", stiffness: 520, damping: 32 }}
					className={cn(
						"inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium whitespace-nowrap",
						tone.className,
					)}
				>
					{status === "verified" ? (
						<Check className="size-3" strokeWidth={2.75} />
					) : checking ? (
						<Loader2 className="size-3 animate-spin" />
					) : (
						<span className={cn("size-1.5 rounded-full", tone.dot)} />
					)}
					{tone.label}
				</motion.span>
			</AnimatePresence>
		</span>
	);
}

/**
 * One DNS record to add, laid out the way a DNS host's form asks for it:
 * type, name, value, priority. Name and value each have a copy button. The
 * status, when known, flips in place as the live check finds the record.
 */
export function RecordRow({
	record,
	checking,
}: {
	record: RecordRowData;
	checking?: boolean;
}) {
	const found = record.status === "verified";
	// The address record of a mail host inside the domain asks for "your
	// server's IP address": a description, with nothing to copy.
	const placeholder = record.type === "A";
	return (
		<li
			className={cn(
				"border-border flex flex-col gap-2 border-b px-4 py-3.5 transition-colors duration-500 last:border-b-0",
				found && "bg-success/[0.04]",
			)}
		>
			<div className="flex items-center gap-2.5">
				<span className="border-border bg-hover inline-flex h-6 min-w-11 items-center justify-center rounded-md border px-1.5 font-mono text-[11.5px] font-semibold">
					{record.type}
				</span>
				{record.purpose ? (
					<span className="text-muted-foreground min-w-0 truncate text-[12.5px]">
						{record.purpose}
					</span>
				) : null}
				<span className="ml-auto">
					{record.status ? (
						<StatusPill status={record.status} checking={checking} />
					) : null}
				</span>
			</div>
			<dl className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-[13px]">
				<dt className="text-muted-foreground text-[12px]">Name</dt>
				<dd className="min-w-0 font-mono text-[12.5px]" title={record.name}>
					{record.host ? (
						<span className="break-all">{record.host}</span>
					) : (
						<span className="text-muted-foreground font-sans italic">
							Leave empty
						</span>
					)}
				</dd>
				<dd>
					{record.host ? (
						<CopyValue value={record.host} label={`${record.type} name`} />
					) : (
						<span className="block size-8" />
					)}
				</dd>
				<dt className="text-muted-foreground text-[12px]">
					{record.type === "MX" ? "Mail server" : "Value"}
				</dt>
				<dd
					className={cn(
						"min-w-0 text-[12.5px] break-all",
						placeholder
							? "text-muted-foreground italic"
							: "text-foreground/90 font-mono",
					)}
				>
					{record.value}
				</dd>
				<dd>
					{placeholder ? (
						<span className="block size-8" />
					) : (
						<CopyValue value={record.value} label={`${record.type} value`} />
					)}
				</dd>
				{record.priority !== null ? (
					<>
						<dt className="text-muted-foreground text-[12px]">Priority</dt>
						<dd className="font-mono text-[12.5px]">{record.priority}</dd>
						<dd />
					</>
				) : null}
			</dl>
			{record.status === "mismatch" ? <FoundInstead record={record} /> : null}
		</li>
	);
}

/** What DNS answers with in place of (or beside) a record, and what to do. */
function FoundInstead({ record }: { record: RecordRowData }) {
	const others = otherValues(record);
	if (!others.length) return null;
	const beside = others.length < (record.found?.length ?? 0);
	const them = others.length === 1 ? "it" : "them";
	return (
		<p className="text-muted-foreground text-[12.5px] leading-relaxed">
			{beside ? "Also found: " : "Found instead: "}
			{others.map((value, index) => (
				<span key={value}>
					{index > 0 ? ", " : null}
					<span className="text-destructive font-mono text-[12px] break-all">
						{value}
					</span>
				</span>
			))}
			.{" "}
			{beside
				? `Remove ${them}, so only the value above is left.`
				: `Replace ${them} with the value above.`}
		</p>
	);
}

export function RecordList({
	records,
	checking,
	className,
}: {
	records: RecordRowData[];
	checking?: boolean;
	className?: string;
}) {
	return (
		<ul
			className={cn(
				"border-border bg-panel overflow-hidden rounded-xl border",
				className,
			)}
		>
			{records.map((record, index) => (
				<RecordRow
					key={`${record.type}-${record.name}-${index}`}
					record={record}
					checking={checking}
				/>
			))}
		</ul>
	);
}

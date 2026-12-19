"use client";

import { cn } from "@mail/ui/lib/utils";
import { Check, CircleAlert, Lock, Minus, Plus } from "lucide-react";

import { type Apex, hostAs } from "@/components/dns-records";

import { Note } from "./frame";
import { type Planned, removalGroups, whyRemove } from "./key-flow";
import { recordKind } from "./model";

/**
 * What applying would do to the zone, in the order it happens: Email Routing
 * off, then every record that goes with why it has to, then every record
 * that comes. Removing and adding never share a list.
 */
export function ZoneReview({
	preview,
	apex,
}: {
	preview: Planned;
	apex: Apex | undefined;
}) {
	const { changes, unchanged } = preview.plan;
	const removals = removalGroups(changes);
	const removed = changes.filter((change) => change.op === "remove").length;
	const additions = changes.flatMap((change) =>
		change.op === "add" ? [change.record] : [],
	);
	return (
		<>
			{preview.emailRouting ? (
				<Note
					tone="warning"
					icon={<CircleAlert />}
					title="Email Routing will be turned off"
				>
					Cloudflare Email Routing receives this domain's mail today and locks
					its records. We turn it off first. Its forwarding rules stop working,
					and mail arrives in Atto instead.
				</Note>
			) : null}

			{removals.length ? (
				<ChangeSection tone="remove" title={`Remove ${removed}`}>
					{removals.map((group) => (
						<li
							key={`${group.for.type} ${group.for.name} ${group.for.value}`}
							className="border-border border-b px-3.5 py-3 last:border-b-0"
						>
							<RecordName
								type={group.for.type}
								host={hostAs(group.for.host, apex)}
							/>
							<ul className="mt-2 flex flex-col gap-1.5">
								{group.records.map((record) => (
									<ValueLine
										key={record.id}
										tone="remove"
										value={record.content}
										priority={record.priority}
										locked={record.locked}
									/>
								))}
							</ul>
							<p className="text-muted-foreground mt-2 text-[12.5px]">
								In the way of the new{" "}
								<span className="text-foreground font-medium">
									{recordKind(group.for)}
								</span>{" "}
								record. {whyRemove(group)}
							</p>
						</li>
					))}
				</ChangeSection>
			) : null}

			{additions.length ? (
				<ChangeSection tone="add" title={`Add ${additions.length}`}>
					{additions.map((record) => (
						<li
							key={`${record.type} ${record.name} ${record.value}`}
							className="border-border border-b px-3.5 py-3 last:border-b-0"
						>
							<RecordName
								type={record.type}
								host={hostAs(record.host, apex)}
								purpose={record.purpose}
							/>
							<ul className="mt-2">
								<ValueLine
									tone="add"
									value={record.value}
									priority={record.priority}
								/>
							</ul>
						</li>
					))}
				</ChangeSection>
			) : null}

			{unchanged.length ? (
				<p className="text-muted-foreground flex items-center gap-2 px-0.5 text-[13px]">
					<Check className="text-success size-3.5 shrink-0" />
					{unchanged.length === 1
						? "1 record is already right and stays as it is."
						: `${unchanged.length} records are already right and stay as they are.`}
				</p>
			) : null}
		</>
	);
}

const TONES = {
	remove: {
		word: "Remove",
		icon: Minus,
		ink: "text-destructive",
		chip: "bg-destructive/12 text-destructive",
		edge: "border-destructive/25",
	},
	add: {
		word: "Add",
		icon: Plus,
		ink: "text-success",
		chip: "bg-success/12 text-success",
		edge: "border-success/30",
	},
} as const;

function ChangeSection({
	tone,
	title,
	children,
}: {
	tone: keyof typeof TONES;
	title: string;
	children: React.ReactNode;
}) {
	const { icon: Icon, chip, edge } = TONES[tone];
	return (
		<section>
			<h3 className="mb-2 flex items-center gap-2 text-[13px] font-medium">
				<span
					aria-hidden
					className={cn("grid size-5 place-items-center rounded-md", chip)}
				>
					<Icon className="size-3" strokeWidth={3} />
				</span>
				{title}
			</h3>
			<ul className={cn("overflow-hidden rounded-lg border", edge)}>
				{children}
			</ul>
		</section>
	);
}

/** A record's type and name, the way the record list writes them. */
function RecordName({
	type,
	host,
	purpose,
}: {
	type: string;
	host: string;
	purpose?: string;
}) {
	return (
		<div className="flex items-center gap-2.5">
			<span className="border-border bg-hover inline-flex h-6 min-w-11 shrink-0 items-center justify-center rounded-md border px-1.5 font-mono text-[11.5px] font-semibold">
				{type}
			</span>
			<span className="min-w-0 font-mono text-[12.5px] break-all">
				{host || (
					<span className="text-muted-foreground font-sans italic">
						Leave empty
					</span>
				)}
			</span>
			{purpose ? (
				<span className="text-muted-foreground ml-auto shrink-0 pl-2 text-[12.5px] max-sm:hidden">
					{purpose}
				</span>
			) : null}
		</div>
	);
}

/**
 * One value going or coming. A long key to add is cut to two lines; the
 * record list under the card has it whole.
 */
function ValueLine({
	tone,
	value,
	priority,
	locked,
}: {
	tone: keyof typeof TONES;
	value: string;
	priority: number | null;
	locked?: boolean;
}) {
	const { word, icon: Icon, ink } = TONES[tone];
	return (
		<li className="flex flex-wrap gap-x-2 font-mono text-[12.5px]">
			<Icon
				aria-hidden
				className={cn("mt-[3px] size-3.5 shrink-0", ink)}
				strokeWidth={2.75}
			/>
			<span className="sr-only">{word}</span>
			<span
				title={value}
				className={cn(
					"min-w-0 flex-1 basis-48 break-all",
					// What goes is shown whole; a long new key is cut to two lines.
					tone === "remove"
						? "decoration-destructive/70 line-through"
						: "line-clamp-2",
				)}
			>
				{value}
			</span>
			{priority !== null || locked ? (
				<span className="text-muted-foreground ml-auto flex shrink-0 items-center gap-2 pl-2 font-sans text-[12px]">
					{locked ? (
						<span className="inline-flex items-center gap-1">
							<Lock className="size-3" aria-hidden />
							Locked
						</span>
					) : null}
					{priority !== null ? `Priority ${priority}` : null}
				</span>
			) : null}
		</li>
	);
}

"use client";

import { cn } from "@mail/ui/lib/utils";
import { useMutation } from "@tanstack/react-query";
import {
	ArrowRight,
	ArrowUpRight,
	ChevronDown,
	CircleAlert,
	Download,
	Hourglass,
	RotateCw,
	Send,
	Trash2,
} from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import {
	type Apex,
	hostAs,
	otherValues,
	RecordList,
	recordRows,
} from "@/components/dns-records";
import { BigButton } from "@/components/form";
import { ease, useReducedMotion } from "@/components/motion";
import { unbroken } from "@/lib/format";
import { client } from "@/utils/orpc";

import { AutoSetupCard, autoHost } from "../auto-setup";
import { useFlow } from "../flow";
import { Note, Num, StepFrame } from "../frame";
import {
	type CheckedRecord,
	type DomainCheck,
	REFUSED,
	recordProgress,
	SENDING_WAIT,
	sendingWait,
} from "../model";
import { useAutoSetup, useCheck, useCheckNow } from "../queries";
import { Fastest } from "../setup-card";
import { ProviderHelp } from "./ownership";

/**
 * The old records to delete: every value found where one of ours belongs
 * that isn't ours, once each.
 */
function oldRecords(records: CheckedRecord[]) {
	const seen = new Set<string>();
	return records.flatMap((record) =>
		record.status === "mismatch"
			? otherValues(record).flatMap((value) => {
					const key = `${record.type} ${record.host} ${value}`;
					if (seen.has(key)) return [];
					seen.add(key);
					return [{ key, type: record.type, host: record.host, value }];
				})
			: [],
	);
}

export function DnsStep() {
	const { facts, go, back, finishLater, finishing } = useFlow();
	const domain = facts.domain;
	const check = useCheck(domain?.id ?? null, { watch: "records" });
	const autoSetup = useAutoSetup(domain);
	const checkNow = useCheckNow("check", domain?.id ?? "");
	const [showOptional, setShowOptional] = useState(false);
	if (!domain) return null;

	const result = check.data?.ok ? check.data.data : undefined;
	const failure = check.data && !check.data.ok ? check.data.message : null;
	// Before the first check comes back, list the records without a status.
	const records: CheckedRecord[] =
		result?.records ??
		domain.records.map((record) => ({
			...record,
			status: "unknown" as const,
			found: [],
		}));
	const required = records.filter((record) => record.required);
	const optional = records.filter((record) => !record.required);
	const progress = recordProgress(result);
	const all = Boolean(result?.verified);
	const stale = oldRecords(records);
	const dns = domain.providers.dns;
	const mail = domain.providers.mail;
	const setup = autoSetup.data?.ok ? autoSetup.data.data : null;
	const auto = autoHost(setup);

	return (
		<StepFrame
			title={
				all
					? "Every record is in place"
					: `Switch ${unbroken(domain.name)}'s mail to Atto`
			}
			description={
				all
					? "Mail for your domain now comes here. One last thing: try it."
					: auto
						? `${auto} can take every record in one go. Or add them one by one.`
						: dns?.zoneImport
							? `${dns.name} can import all of them from one file. Or add them one by one.`
							: "Add these records where you manage DNS. You can keep this page open; each one ticks off when we find it."
			}
			onBack={back}
			onSubmit={() => go("test")}
			footer={
				<>
					{all ? null : (
						<BigButton tone="ghost" loading={finishing} onClick={finishLater}>
							Finish later
						</BigButton>
					)}
					<BigButton type="submit">
						{all ? "Send a test" : "Continue"}
						<ArrowRight />
					</BigButton>
				</>
			}
		>
			<Progress
				found={progress.found}
				total={progress.total || required.length}
				checkedAt={check.dataUpdatedAt}
				checking={check.isFetching}
				failure={failure}
				onCheck={() => void check.refetch()}
				records={required}
			/>

			{setup ? (
				<AutoSetupCard
					setup={setup}
					step="dns"
					domain={domain}
					settled={all}
					onApplied={checkNow}
				/>
			) : null}

			{dns?.zoneImport ? (
				<ImportCard
					fastest={!auto}
					domainId={domain.id}
					host={dns.name}
					path={dns.zoneImport.path}
					note={dns.zoneImport.note}
					url={dns.dnsUrl}
					tips={dns.tips}
				/>
			) : (
				<ProviderHelp
					providers={domain.providers}
					name={domain.name}
					what="the records below"
					tips
				/>
			)}

			{stale.length ? (
				<StaleRecords
					records={stale}
					apex={dns?.apex}
					dnsHost={dns?.name ?? null}
					mailHost={mail && !mail.here ? mail.name : null}
				/>
			) : null}

			{mail && !mail.here && mail.tips.length ? (
				<Note
					icon={<CircleAlert />}
					tone="warning"
					title={`Moving from ${mail.name}`}
				>
					<ul className="flex list-disc flex-col gap-1 pl-4">
						{mail.tips.map((tip) => (
							<li key={tip}>{tip}</li>
						))}
					</ul>
				</Note>
			) : null}

			<div>
				<h2 className="mb-2.5 text-[13px] font-medium">
					{dns?.zoneImport ? "Or add each record by hand" : "Records to add"}
				</h2>
				<RecordList
					records={recordRows(required, dns?.apex)}
					checking={check.isFetching}
				/>
			</div>

			{optional.length ? (
				<div>
					<button
						type="button"
						aria-expanded={showOptional}
						onClick={() => setShowOptional(!showOptional)}
						className="focus-ring text-muted-foreground hover:text-foreground flex h-9 items-center gap-1.5 rounded text-[13.5px]"
					>
						<ChevronDown
							className={cn(
								"size-4 transition-transform",
								!showOptional && "-rotate-90",
							)}
						/>
						{optional.length} optional{" "}
						{optional.length === 1 ? "record" : "records"}
					</button>
					{showOptional ? (
						<div className="mt-2">
							<p className="text-muted-foreground mb-2.5 text-[13px]">
								Not needed for mail to work. They turn on reports about delivery
								problems.
							</p>
							<RecordList
								records={recordRows(optional, dns?.apex)}
								checking={check.isFetching}
							/>
						</div>
					) : null}
				</div>
			) : null}

			<Sending state={result?.sending ?? domain.sending} check={result} />
		</StepFrame>
	);
}

function Progress({
	found,
	total,
	records,
	checkedAt,
	checking,
	failure,
	onCheck,
}: {
	found: number;
	total: number;
	records: CheckedRecord[];
	checkedAt: number;
	checking: boolean;
	failure: string | null;
	onCheck: () => void;
}) {
	const reduce = useReducedMotion();
	const all = total > 0 && found === total;
	return (
		<div
			className={cn(
				"rounded-xl border px-4 py-3.5 transition-colors duration-500",
				all ? "border-success/30 bg-success/[0.05]" : "border-border bg-panel",
			)}
		>
			<div className="flex items-center gap-3">
				<p className="text-[14px] font-medium tabular-nums" aria-live="polite">
					{checkedAt === 0
						? "Checking your DNS…"
						: `${found} of ${total} records found`}
				</p>
				<button
					type="button"
					onClick={onCheck}
					disabled={checking}
					className="focus-ring text-muted-foreground hover:text-foreground hover:bg-hover ml-auto inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] disabled:opacity-60"
				>
					<RotateCw className={cn("size-3.5", checking && "animate-spin")} />
					{checking ? "Checking" : "Check now"}
				</button>
			</div>
			<div
				className="mt-3 grid gap-1"
				style={{
					gridTemplateColumns: `repeat(${Math.max(records.length, 1)}, minmax(0, 1fr))`,
				}}
				aria-hidden
			>
				{records.map((record, index) => (
					<span
						key={index}
						className="bg-active relative h-1.5 overflow-hidden rounded-full"
					>
						<motion.span
							className="bg-success absolute inset-0 origin-left rounded-full"
							initial={false}
							animate={{ scaleX: record.status === "verified" ? 1 : 0 }}
							transition={
								reduce
									? { duration: 0 }
									: { duration: 0.6, ease, delay: index * 0.05 }
							}
						/>
					</span>
				))}
			</div>
			<p className="text-muted-foreground mt-2.5 text-[12.5px]">
				{failure
					? `The last check failed (${failure}). We'll try again in a few seconds.`
					: all
						? "Everything resolves. Mail for your domain now comes here."
						: "We check every 10 seconds. Changes usually show within minutes, sometimes an hour or two. You don't have to wait here."}
			</p>
		</div>
	);
}

function ImportCard({
	fastest,
	domainId,
	host,
	path,
	note,
	url,
	tips,
}: {
	/** No quicker way is on offer above it. */
	fastest: boolean;
	domainId: string;
	host: string;
	path: string;
	note: string | null;
	url: string | null;
	tips: string[];
}) {
	const download = useMutation({
		mutationFn: () => client.domains.zoneFile({ id: domainId }),
		onSuccess: ({ filename, content }) => {
			const link = document.createElement("a");
			link.href = URL.createObjectURL(
				new Blob([content], { type: "text/plain" }),
			);
			link.download = filename;
			link.click();
			URL.revokeObjectURL(link.href);
		},
	});
	return (
		<div className="border-border bg-panel rounded-xl border">
			<div className="border-border flex items-center gap-2 border-b px-4 py-3">
				<p className="text-[14px] font-medium">
					{fastest ? "Import them in one go" : "Or import them from a file"}
				</p>
				{fastest ? (
					<span className="ml-auto">
						<Fastest />
					</span>
				) : null}
			</div>
			<ol className="flex flex-col gap-4 px-4 py-4 text-[13.5px]">
				<li className="flex gap-3">
					<Num n={1} />
					<div className="min-w-0 flex-1">
						<p>Download the records as a zone file.</p>
						<BigButton
							tone="secondary"
							className="mt-2.5 h-9 text-[13.5px]"
							loading={download.isPending}
							onClick={() => download.mutate()}
						>
							<Download />
							Download zone file
						</BigButton>
						{download.error ? (
							<p className="text-destructive mt-2 text-[13px]">
								Couldn't build the file: {download.error.message}
							</p>
						) : null}
					</div>
				</li>
				<li className="flex gap-3">
					<Num n={2} />
					<div className="min-w-0 flex-1">
						<p>
							In {host}, go to{" "}
							<span className="text-foreground font-medium">{path}</span>, and
							choose the file.
						</p>
						{url ? (
							<a
								href={url}
								target="_blank"
								rel="noreferrer"
								className="focus-ring mt-1.5 inline-flex items-center gap-1 rounded font-medium hover:underline"
							>
								Open {host} DNS
								<ArrowUpRight className="size-3.5" />
							</a>
						) : null}
					</div>
				</li>
				{note || tips.length ? (
					<li className="flex gap-3">
						<Num n={3} />
						<ul className="text-muted-foreground flex min-w-0 flex-1 flex-col gap-1">
							{note ? (
								<li className="text-foreground font-medium">{note}</li>
							) : null}
							{tips.map((tip) => (
								<li key={tip}>{tip}</li>
							))}
						</ul>
					</li>
				) : null}
			</ol>
		</div>
	);
}

/** Records already at the names ours need, which have to go first. */
function StaleRecords({
	records,
	apex,
	dnsHost,
	mailHost,
}: {
	records: ReturnType<typeof oldRecords>;
	apex: Apex | undefined;
	dnsHost: string | null;
	mailHost: string | null;
}) {
	const one = records.length === 1;
	return (
		<Note
			tone="warning"
			icon={<Trash2 />}
			title={`Remove ${one ? "this old record" : "these old records"} first`}
		>
			<p>
				{one ? "It sits" : "They sit"} where the new records go
				{mailHost ? ` and still send${one ? "s" : ""} mail to ${mailHost}` : ""}
				. Delete {one ? "it" : "them"}
				{dnsHost ? ` in ${dnsHost}` : ""}, then add ours.
			</p>
			<ul className="mt-2.5 grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 font-mono text-[12.5px]">
				{records.map((old) => (
					<li
						key={old.key}
						className="text-foreground col-span-3 grid grid-cols-subgrid"
					>
						<span className="font-semibold">{old.type}</span>
						<span className="text-muted-foreground max-w-[16ch] truncate">
							{hostAs(old.host, apex) || "(empty)"}
						</span>
						<span className="decoration-destructive/70 min-w-0 break-all line-through">
							{old.value}
						</span>
					</li>
				))}
			</ul>
		</Note>
	);
}

function Sending({
	state,
	check,
}: {
	state: DomainCheck["sending"];
	check: DomainCheck | undefined;
}) {
	if (state === null) return null;
	if (state === "ready")
		return (
			<Note tone="success" icon={<Send />} title="Sending is ready">
				Mail from your domain goes out signed through Amazon SES.
			</Note>
		);
	const wait = SENDING_WAIT[sendingWait(check)];
	return (
		<Note icon={<Hourglass />} title={wait.title}>
			{wait.text} {REFUSED}
		</Note>
	);
}

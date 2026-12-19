"use client";

import { cn } from "@mail/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	Check,
	ChevronDown,
	Compass,
	Copy,
	Globe,
	MoreHorizontal,
	Plus,
	RefreshCw,
	Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { useApp } from "@/components/app-context";
import { Page } from "@/components/page";
import {
	Badge,
	Button,
	EmptyState,
	Field,
	Input,
	Menu,
	MenuContent,
	MenuItem,
	MenuTrigger,
	Modal,
	ModalBody,
	ModalFooter,
	Spinner,
	Tip,
} from "@/components/ui";
import { orpc } from "@/utils/orpc";

type DomainData = Awaited<ReturnType<typeof orpc.domains.list.call>>[number];
type RecordData = DomainData["records"][number];
type Status = "verified" | "mismatch" | "missing" | "unknown";

const STATUS: Record<
	Status,
	{ label: string; tone: "success" | "warning" | "danger" | "neutral" }
> = {
	verified: { label: "Verified", tone: "success" },
	mismatch: { label: "Wrong value", tone: "danger" },
	missing: { label: "Not found", tone: "warning" },
	unknown: { label: "Unchecked", tone: "neutral" },
};

function CopyButton({ value, label }: { value: string; label: string }) {
	const [copied, setCopied] = useState(false);
	return (
		<Tip label={copied ? "Copied" : `Copy ${label}`} side="top">
			<button
				type="button"
				aria-label={`Copy ${label}`}
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(value);
						setCopied(true);
						setTimeout(() => setCopied(false), 1500);
					} catch {
						toast.error("Could not copy to the clipboard");
					}
				}}
				className="focus-ring text-subtle hover:bg-hover hover:text-foreground grid size-6 shrink-0 place-items-center rounded max-md:size-9"
			>
				{copied ? (
					<Check className="text-success size-3.5" />
				) : (
					<Copy className="size-3.5" />
				)}
			</button>
		</Tip>
	);
}

function RecordRow({
	record,
	status,
	checking,
}: {
	record: RecordData;
	status?: Status;
	checking: boolean;
}) {
	const placeholder = record.type === "A";
	return (
		<div className="border-border grid grid-cols-[52px_minmax(0,1fr)_minmax(0,1.6fr)_56px_100px] items-center gap-3 border-b px-4 py-2.5 last:border-b-0 max-md:grid-cols-[52px_minmax(0,1fr)_100px]">
			<span className="font-mono text-[12px] font-medium">{record.type}</span>
			<div className="flex min-w-0 items-center gap-1">
				<span className="truncate font-mono text-[12px]" title={record.name}>
					{record.host}
				</span>
				<CopyButton value={record.host} label="name" />
			</div>
			<div className="flex min-w-0 items-center gap-1 max-md:col-span-3 max-md:row-start-2">
				<span
					className={cn(
						"truncate text-[12px]",
						placeholder ? "text-muted-foreground italic" : "font-mono",
					)}
					title={record.value}
				>
					{record.value}
				</span>
				{placeholder ? null : <CopyButton value={record.value} label="value" />}
			</div>
			<span className="text-muted-foreground font-mono text-[12px] max-md:hidden">
				{record.priority ?? "—"}
			</span>
			<span className="justify-self-start">
				{checking ? (
					<Spinner className="size-3.5" />
				) : (
					<Badge tone={STATUS[status ?? "unknown"].tone} dot>
						{STATUS[status ?? "unknown"].label}
					</Badge>
				)}
			</span>
		</div>
	);
}

function RecordTable({
	title,
	hint,
	rows,
	checking,
}: {
	title: string;
	hint: string;
	rows: { record: RecordData; status?: Status }[];
	checking: boolean;
}) {
	return (
		<div>
			<div className="mb-2 flex items-baseline gap-x-2 max-md:flex-col">
				<h3 className="text-[13px] font-medium">{title}</h3>
				<span className="text-subtle text-[12.5px]">{hint}</span>
			</div>
			<div className="border-border overflow-hidden rounded-lg border">
				<div className="border-border bg-hover text-muted-foreground grid grid-cols-[52px_minmax(0,1fr)_minmax(0,1.6fr)_56px_100px] gap-3 border-b px-4 py-2 text-[12px] font-medium max-md:hidden">
					<span>Type</span>
					<span>Name</span>
					<span>Value</span>
					<span>Priority</span>
					<span>Status</span>
				</div>
				{rows.map(({ record, status }, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: records have no stable id and never reorder
					<RecordRow
						key={`${record.type}-${record.name}-${index}`}
						record={record}
						status={status}
						checking={checking}
					/>
				))}
			</div>
		</div>
	);
}

function DomainCard({ domain }: { domain: DomainData }) {
	const { addresses } = useApp();
	const queryClient = useQueryClient();
	const [showOptional, setShowOptional] = useState(false);
	const check = useQuery(
		orpc.domains.check.queryOptions({
			input: { id: domain.id },
			staleTime: 60_000,
			retry: false,
		}),
	);
	const refresh = () =>
		queryClient.invalidateQueries({ queryKey: orpc.domains.key() });
	const setCatchAll = useMutation(
		orpc.domains.setCatchAll.mutationOptions({
			onSuccess: () => refresh(),
			onError: (error) => toast.error(error.message),
		}),
	);
	const remove = useMutation(
		orpc.domains.remove.mutationOptions({
			onSuccess: async () => {
				await refresh();
				toast(`${domain.name} removed`);
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const rows = domain.records.map((record, index) => ({
		record,
		status: check.data?.records[index]?.status,
	}));
	const sending = check.data?.sending ?? domain.sending;
	const required = rows.filter((row) => row.record.required);
	const optional = rows.filter((row) => !row.record.required);
	const local = addresses.filter((address) =>
		address.email.endsWith(`@${domain.name}`),
	);

	return (
		<section className="border-border flex flex-col gap-6 rounded-xl border p-5 md:p-6">
			<header className="flex flex-wrap items-center gap-3">
				<div className="border-border bg-hover text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg border">
					<Globe className="size-4" />
				</div>
				<div className="min-w-0 flex-1 max-sm:basis-[calc(100%-48px)]">
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="truncate text-[15px] font-semibold tracking-tight">
							{domain.name}
						</h2>
						{check.isPending ? null : check.data?.verified ? (
							<Badge tone="success" dot>
								Verified
							</Badge>
						) : (
							<Badge tone="warning" dot>
								DNS pending
							</Badge>
						)}
						{sending === "ready" ? (
							<Badge tone="success" dot>
								Sending: ready
							</Badge>
						) : sending === "pending" ? (
							<Badge tone="warning" dot>
								Sending: waiting for DKIM records
							</Badge>
						) : null}
					</div>
					<p className="text-muted-foreground text-[12.5px]">
						{domain.addressCount}{" "}
						{domain.addressCount === 1 ? "address" : "addresses"}
						{domain.mailHost ? ` · mail server ${domain.mailHost}` : ""}
					</p>
					{sending === "pending" ? (
						<p className="text-muted-foreground text-[12.5px]">
							Mail to other providers starts once Amazon SES finds the DKIM
							records below. It can take up to 72 hours after you add them.
						</p>
					) : null}
				</div>
				{check.data && !check.data.verified ? (
					<GuidedSetupLink domainId={domain.id} step="dns" />
				) : null}
				<Button loading={check.isFetching} onClick={() => check.refetch()}>
					{check.isFetching ? null : <RefreshCw />}
					Verify DNS
				</Button>
				<Menu>
					<MenuTrigger
						aria-label={`Actions for ${domain.name}`}
						className="focus-ring text-muted-foreground hover:bg-hover hover:text-foreground data-popup-open:bg-hover grid size-8 place-items-center rounded-md max-md:size-10"
					>
						<MoreHorizontal className="size-4" />
					</MenuTrigger>
					<MenuContent align="end">
						<MenuItem
							danger
							onClick={() => {
								if (
									window.confirm(`Remove ${domain.name} from the mail server?`)
								)
									remove.mutate({ id: domain.id });
							}}
						>
							<Trash2 />
							Remove domain
						</MenuItem>
					</MenuContent>
				</Menu>
			</header>

			<RecordTable
				title="Required records"
				hint="Add these at your DNS provider so mail can be delivered and trusted."
				rows={required}
				checking={check.isFetching}
			/>

			{optional.length ? (
				<div>
					<button
						type="button"
						onClick={() => setShowOptional(!showOptional)}
						aria-expanded={showOptional}
						className="focus-ring text-muted-foreground hover:text-foreground flex items-center gap-1.5 rounded text-[13px] max-md:h-10 max-md:text-[14px]"
					>
						<ChevronDown
							className={cn(
								"size-3.5 transition-transform",
								!showOptional && "-rotate-90",
							)}
						/>
						{optional.length} optional records
					</button>
					{showOptional ? (
						<div className="mt-3">
							<RecordTable
								title="Optional records"
								hint="Not needed for mail to work. They turn on TLS failure reports and send bounces through your own domain instead of Amazon's."
								rows={optional}
								checking={check.isFetching}
							/>
						</div>
					) : null}
				</div>
			) : null}

			<div className="border-border flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-5">
				<div className="min-w-0 flex-1">
					<h3 className="text-[13px] font-medium">Catch-all</h3>
					<p className="text-muted-foreground text-[12.5px]">
						Deliver mail for any name that does not exist on {domain.name} to
						one address.
					</p>
				</div>
				<select
					aria-label={`Catch-all address for ${domain.name}`}
					value={domain.catchAllAddress ?? ""}
					disabled={setCatchAll.isPending}
					onChange={(event) =>
						setCatchAll.mutate({
							id: domain.id,
							address: event.target.value || null,
						})
					}
					className="focus-ring border-input h-8 cursor-pointer rounded-md border bg-transparent px-2 text-[13px] disabled:opacity-50 max-md:h-10 max-sm:text-[16px]"
				>
					<option value="" className="bg-popover text-popover-foreground">
						Off
					</option>
					{local.map((address) => (
						<option
							key={address.id}
							value={address.email}
							className="bg-popover text-popover-foreground"
						>
							{address.email}
						</option>
					))}
				</select>
			</div>
		</section>
	);
}

/** Opens the guided setup at the step this domain is stuck on. */
function GuidedSetupLink({
	domainId,
	step,
}: {
	domainId: string;
	step: "ownership" | "dns";
}) {
	return (
		<Link
			href={`/onboarding?domain=${encodeURIComponent(domainId)}&step=${step}`}
			className="focus-ring border-border bg-hover text-foreground hover:bg-active inline-flex h-8 shrink-0 items-center gap-2 rounded-md border px-3 text-[13px] font-medium whitespace-nowrap max-md:h-10 max-md:px-3.5 max-md:text-[14px]"
		>
			<Compass className="size-3.5" />
			Open guided setup
		</Link>
	);
}

/** A claimed domain that still has to be proven: shows the one record to add. */
function PendingDomainCard({ domain }: { domain: DomainData }) {
	const queryClient = useQueryClient();
	const refresh = () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: orpc.domains.key() }),
			queryClient.invalidateQueries({ queryKey: orpc.workspace.key() }),
		]);
	const verify = useMutation(
		orpc.domains.verify.mutationOptions({
			onSuccess: async ({ verified }) => {
				if (verified) {
					await refresh();
					toast.success(`${domain.name} is verified`);
				} else {
					toast.error(
						`No matching TXT record at ${domain.verification.name} yet. DNS changes can take a few minutes; try again shortly.`,
					);
				}
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const remove = useMutation(
		orpc.domains.remove.mutationOptions({
			onSuccess: () => refresh(),
			onError: (error) => toast.error(error.message),
		}),
	);
	const record = domain.verification;

	return (
		<section className="border-border flex flex-col gap-5 rounded-xl border p-5 md:p-6">
			<header className="flex flex-wrap items-center gap-3">
				<div className="border-border bg-hover text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg border">
					<Globe className="size-4" />
				</div>
				<div className="min-w-0 flex-1 max-sm:basis-[calc(100%-48px)]">
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="truncate text-[15px] font-semibold tracking-tight">
							{domain.name}
						</h2>
						<Badge tone="warning" dot>
							Ownership not verified
						</Badge>
					</div>
					<p className="text-muted-foreground text-[12.5px]">
						Add this record at your DNS provider to prove the domain is yours.
					</p>
				</div>
				<GuidedSetupLink domainId={domain.id} step="ownership" />
				<Button
					variant="primary"
					loading={verify.isPending}
					onClick={() => verify.mutate({ id: domain.id })}
				>
					Verify
				</Button>
				<Button
					variant="ghost"
					size="icon"
					aria-label={`Remove ${domain.name}`}
					loading={remove.isPending}
					onClick={() => remove.mutate({ id: domain.id })}
				>
					{remove.isPending ? null : <Trash2 />}
				</Button>
			</header>

			<div className="border-border overflow-hidden rounded-lg border">
				<div className="border-border bg-hover text-muted-foreground grid grid-cols-[52px_minmax(0,1fr)_minmax(0,1.6fr)] gap-3 border-b px-4 py-2 text-[12px] font-medium max-md:hidden">
					<span>Type</span>
					<span>Name</span>
					<span>Value</span>
				</div>
				<div className="grid grid-cols-[52px_minmax(0,1fr)_minmax(0,1.6fr)] items-center gap-3 px-4 py-2.5 max-md:grid-cols-1 max-md:gap-1">
					<span className="font-mono text-[12px] font-medium">
						{record.type}
					</span>
					<div className="flex min-w-0 items-center gap-1">
						<span
							className="truncate font-mono text-[12px]"
							title={record.name}
						>
							{record.host}
						</span>
						<CopyButton value={record.host} label="name" />
					</div>
					<div className="flex min-w-0 items-center gap-1">
						<span
							className="truncate font-mono text-[12px]"
							title={record.value}
						>
							{record.value}
						</span>
						<CopyButton value={record.value} label="value" />
					</div>
				</div>
			</div>
			<p className="text-subtle text-[12.5px]">
				{domain.zone === domain.name ? null : (
					<>
						The name is relative to {domain.zone}, so the full record is{" "}
						<span className="font-mono text-[12px]">{record.name}</span>.{" "}
					</>
				)}
				Once it is verified you will get the records that route mail for{" "}
				{domain.name} to your inbox.
			</p>
		</section>
	);
}

function NewDomainDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const queryClient = useQueryClient();
	const [name, setName] = useState("");
	const create = useMutation(
		orpc.domains.create.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({ queryKey: orpc.domains.key() });
				await queryClient.invalidateQueries({ queryKey: orpc.workspace.key() });
				setName("");
				onOpenChange(false);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			title="Add domain"
			description="Use a domain you own. First you prove it is yours with one DNS record, then you get the records that route its mail here."
		>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					create.mutate({ name });
				}}
			>
				<ModalBody>
					<Field label="Domain">
						<Input
							autoFocus
							required
							value={name}
							onChange={(event) =>
								setName(event.target.value.trim().toLowerCase())
							}
							placeholder="example.com"
							className="h-9"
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
						disabled={!name}
					>
						Add domain
					</Button>
				</ModalFooter>
			</form>
		</Modal>
	);
}

export default function DomainsPage() {
	const domains = useQuery(orpc.domains.list.queryOptions());
	const [creating, setCreating] = useState(false);

	return (
		<Page
			title="Domains"
			description="Your domains, and the DNS records each one needs."
			action={
				<Button variant="primary" onClick={() => setCreating(true)}>
					<Plus />
					Add domain
				</Button>
			}
		>
			{domains.isPending ? (
				<div className="grid h-40 place-items-center">
					<Spinner />
				</div>
			) : domains.isError ? (
				<div className="border-border rounded-lg border">
					<EmptyState
						title="Could not reach the mail server"
						description={domains.error.message}
						action={
							<Button onClick={() => domains.refetch()}>Try again</Button>
						}
					/>
				</div>
			) : domains.data.length === 0 ? (
				<div className="border-border rounded-lg border">
					<EmptyState
						icon={<Globe />}
						title="No domains yet"
						description="Add the domain you want to send and receive mail on."
						action={
							<Button variant="primary" onClick={() => setCreating(true)}>
								Add domain
							</Button>
						}
					/>
				</div>
			) : (
				domains.data.map((domain) =>
					domain.active ? (
						<DomainCard key={domain.id} domain={domain} />
					) : (
						<PendingDomainCard key={domain.id} domain={domain} />
					),
				)
			)}
			<NewDomainDialog open={creating} onOpenChange={setCreating} />
		</Page>
	);
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	AtSign,
	Globe,
	HardDriveDownload,
	ImagePlus,
	Inbox,
	MoreHorizontal,
	Pencil,
	Plus,
	Trash2,
	X,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import { type MailAddress, useApp } from "@/components/app-context";
import { AvatarEditor } from "@/components/avatar-editor";
import { Page } from "@/components/page";
import {
	Avatar,
	Button,
	EmptyState,
	Field,
	Input,
	Menu,
	MenuContent,
	MenuItem,
	MenuSeparator,
	MenuTrigger,
	Modal,
	ModalBody,
	ModalFooter,
	Spinner,
} from "@/components/ui";
import { formatBytes } from "@/lib/format";
import { orpc } from "@/utils/orpc";

import { ImportDialog } from "./import-dialog";

type DomainOption = { id: string; name: string };

/** A name input joined to a domain picker: `name` @ `example.com`. */
function LocalPartInput({
	name,
	onName,
	domainId,
	onDomain,
	domains,
}: {
	name: string;
	onName: (value: string) => void;
	domainId: string;
	onDomain: (value: string) => void;
	domains: DomainOption[];
}) {
	return (
		<div className="border-input focus-within:border-ring flex h-9 items-center rounded-md border">
			<input
				autoFocus
				required
				value={name}
				onChange={(event) =>
					onName(event.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""))
				}
				placeholder="info"
				aria-label="Name"
				className="placeholder:text-subtle h-full min-w-0 flex-1 bg-transparent px-2.5 text-[13px] outline-none"
			/>
			<span className="text-subtle">@</span>
			<select
				value={domainId}
				onChange={(event) => onDomain(event.target.value)}
				aria-label="Domain"
				className="text-muted-foreground h-full max-w-[55%] cursor-pointer bg-transparent pr-2 pl-1 text-[13px] outline-none"
			>
				{domains.map((domain) => (
					<option
						key={domain.id}
						value={domain.id}
						className="bg-popover text-popover-foreground"
					>
						{domain.name}
					</option>
				))}
			</select>
		</div>
	);
}

function useRefresh() {
	const queryClient = useQueryClient();
	return () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: orpc.addresses.key() }),
			queryClient.invalidateQueries({ queryKey: orpc.workspace.key() }),
			queryClient.invalidateQueries({ queryKey: orpc.domains.key() }),
		]);
}

function NewAddressDialog({
	open,
	onOpenChange,
	domains,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	domains: DomainOption[];
}) {
	const { selectMailbox } = useApp();
	const router = useRouter();
	const refresh = useRefresh();
	const [name, setName] = useState("");
	const [displayName, setDisplayName] = useState("");
	const [domainId, setDomainId] = useState(domains[0]?.id ?? "");
	const create = useMutation(
		orpc.addresses.create.mutationOptions({
			onSuccess: async ({ id, email }) => {
				await refresh();
				selectMailbox(id);
				toast.success(`${email} is ready`);
				onOpenChange(false);
				router.push("/mail/inbox");
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const domain = domains.find((d) => d.id === domainId) ?? domains[0];

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			title="New address"
			description="Each address has its own inbox. You can add more names to it later as aliases."
		>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					if (!domain) return;
					create.mutate({
						name,
						domainId: domain.id,
						displayName: displayName.trim() || name,
					});
				}}
			>
				<ModalBody>
					<Field label="Address">
						<LocalPartInput
							name={name}
							onName={setName}
							domainId={domain?.id ?? ""}
							onDomain={setDomainId}
							domains={domains}
						/>
					</Field>
					<Field label="Display name" hint="Shown to people you write to.">
						<Input
							value={displayName}
							onChange={(event) => setDisplayName(event.target.value)}
							placeholder="Your name or company"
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
						disabled={!name || !domain}
					>
						Create address
					</Button>
				</ModalFooter>
			</form>
		</Modal>
	);
}

function AliasDialog({
	address,
	onClose,
	domains,
}: {
	address: MailAddress;
	onClose: () => void;
	domains: DomainOption[];
}) {
	const refresh = useRefresh();
	const [name, setName] = useState("");
	const [domainId, setDomainId] = useState(
		domains.find((d) => address.email.endsWith(`@${d.name}`))?.id ??
			domains[0]?.id ??
			"",
	);
	const save = useMutation(
		orpc.addresses.setAliases.mutationOptions({
			onSuccess: async () => {
				await refresh();
				toast.success("Alias added");
				onClose();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<Modal
			open
			onOpenChange={(open) => !open && onClose()}
			title="Add alias"
			description={`Mail sent to the alias arrives in ${address.email}, and you can send from it too.`}
		>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					save.mutate({
						id: address.id,
						aliases: [
							...address.aliases.map(({ name, domainId }) => ({
								name,
								domainId,
							})),
							{ name, domainId },
						],
					});
				}}
			>
				<ModalBody>
					<Field label="Alias">
						<LocalPartInput
							name={name}
							onName={setName}
							domainId={domainId}
							onDomain={setDomainId}
							domains={domains}
						/>
					</Field>
				</ModalBody>
				<ModalFooter>
					<Button variant="ghost" onClick={onClose}>
						Cancel
					</Button>
					<Button
						type="submit"
						variant="primary"
						loading={save.isPending}
						disabled={!name}
					>
						Add alias
					</Button>
				</ModalFooter>
			</form>
		</Modal>
	);
}

function RenameDialog({
	address,
	onClose,
}: {
	address: MailAddress;
	onClose: () => void;
}) {
	const refresh = useRefresh();
	const [displayName, setDisplayName] = useState(address.displayName);
	const rename = useMutation(
		orpc.addresses.rename.mutationOptions({
			onSuccess: async () => {
				await refresh();
				onClose();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<Modal
			open
			onOpenChange={(open) => !open && onClose()}
			title="Display name"
		>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					rename.mutate({ id: address.id, displayName });
				}}
			>
				<ModalBody>
					<Field label={`Name shown on mail from ${address.email}`}>
						<Input
							autoFocus
							required
							value={displayName}
							onChange={(event) => setDisplayName(event.target.value)}
							className="h-9"
						/>
					</Field>
				</ModalBody>
				<ModalFooter>
					<Button variant="ghost" onClick={onClose}>
						Cancel
					</Button>
					<Button
						type="submit"
						variant="primary"
						loading={rename.isPending}
						disabled={!displayName.trim()}
					>
						Save
					</Button>
				</ModalFooter>
			</form>
		</Modal>
	);
}

function DeleteDialog({
	address,
	onClose,
}: {
	address: MailAddress;
	onClose: () => void;
}) {
	const refresh = useRefresh();
	const [confirm, setConfirm] = useState("");
	const remove = useMutation(
		orpc.addresses.remove.mutationOptions({
			onSuccess: async () => {
				await refresh();
				toast(`${address.email} deleted`);
				onClose();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<Modal
			open
			onOpenChange={(open) => !open && onClose()}
			title="Delete address"
			description={`This permanently deletes ${address.email} and all of its mail. It cannot be undone.`}
		>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					remove.mutate({ id: address.id });
				}}
			>
				<ModalBody>
					<Field label={`Type ${address.email} to confirm`}>
						<Input
							autoFocus
							value={confirm}
							onChange={(event) => setConfirm(event.target.value)}
							className="h-9"
						/>
					</Field>
				</ModalBody>
				<ModalFooter>
					<Button variant="ghost" onClick={onClose}>
						Cancel
					</Button>
					<Button
						type="submit"
						variant="danger"
						loading={remove.isPending}
						disabled={confirm.trim() !== address.email}
					>
						Delete address
					</Button>
				</ModalFooter>
			</form>
		</Modal>
	);
}

function Addresses() {
	const { addresses, addressesLoading, selectMailbox } = useApp();
	const router = useRouter();
	const searchParams = useSearchParams();
	const refresh = useRefresh();
	const domainQuery = useQuery(orpc.domains.list.queryOptions());
	// Addresses can only be created on domains whose ownership is verified.
	const domains = (domainQuery.data ?? [])
		.filter((domain) => domain.active)
		.map(({ id, name }) => ({ id, name }));
	const pendingOnly =
		!domainQuery.isPending &&
		(domainQuery.data?.length ?? 0) > 0 &&
		domains.length === 0;

	const [creating, setCreating] = useState(searchParams.get("new") === "1");
	const [dialog, setDialog] = useState<{
		kind: "alias" | "rename" | "delete" | "picture" | "import";
		address: MailAddress;
	} | null>(null);
	const setAliases = useMutation(
		orpc.addresses.setAliases.mutationOptions({
			onSuccess: () => refresh(),
			onError: (error) => toast.error(error.message),
		}),
	);

	const loading = addressesLoading || domainQuery.isPending;
	const noDomain = !loading && domains.length === 0;

	return (
		<Page
			title="Addresses"
			description="The mailboxes on your domains, and the alias names that deliver to them."
			action={
				<Button
					variant="primary"
					disabled={loading || noDomain}
					onClick={() => setCreating(true)}
				>
					<Plus />
					New address
				</Button>
			}
		>
			{loading ? (
				<div className="grid h-40 place-items-center">
					<Spinner />
				</div>
			) : domainQuery.isError ? (
				<div className="border-border rounded-lg border">
					<EmptyState
						title="Could not reach the mail server"
						description={domainQuery.error.message}
						action={
							<Button onClick={() => domainQuery.refetch()}>Try again</Button>
						}
					/>
				</div>
			) : noDomain ? (
				<div className="border-border rounded-lg border">
					<EmptyState
						icon={<Globe />}
						title={
							pendingOnly ? "Verify your domain first" : "Add a domain first"
						}
						description={
							pendingOnly
								? "Your domain is waiting for its ownership record. Finish that step, then create addresses."
								: "Addresses live on a domain you own. Connect one to get started."
						}
						action={
							<Link href="/domains">
								<Button variant="primary">Go to domains</Button>
							</Link>
						}
					/>
				</div>
			) : addresses.length === 0 ? (
				<div className="border-border rounded-lg border">
					<EmptyState
						icon={<AtSign />}
						title="No addresses yet"
						description={`Create your first one, like info@${domains[0]?.name}.`}
						action={
							<Button variant="primary" onClick={() => setCreating(true)}>
								New address
							</Button>
						}
					/>
				</div>
			) : (
				<div className="border-border overflow-hidden rounded-lg border">
					<div className="border-border bg-hover text-muted-foreground grid grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_90px_36px] items-center gap-4 border-b px-4 py-2 text-[12px] font-medium max-md:grid-cols-[minmax(0,1fr)_36px]">
						<span>Address</span>
						<span className="max-md:hidden">Aliases</span>
						<span className="max-md:hidden">Storage</span>
						<span />
					</div>
					{addresses.map((address) => (
						<div
							key={address.id}
							className="border-border grid grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_90px_36px] items-center gap-4 border-b px-4 py-3 last:border-b-0 max-md:grid-cols-[minmax(0,1fr)_36px]"
						>
							<div className="flex min-w-0 items-center gap-3">
								<Avatar
									name={address.displayName}
									seed={address.email}
									src={address.image}
									size={28}
									className="rounded-md"
								/>
								<div className="min-w-0">
									<div className="truncate font-medium">{address.email}</div>
									<div className="text-muted-foreground truncate text-[12.5px]">
										{address.displayName}
									</div>
									{address.aliases.length ? (
										<div className="text-subtle truncate text-[12px] md:hidden">
											Also{" "}
											{address.aliases.map((alias) => alias.email).join(", ")}
										</div>
									) : null}
								</div>
							</div>
							<div className="flex min-w-0 flex-wrap gap-1 max-md:hidden">
								{address.aliases.length === 0 ? (
									<span className="text-subtle">None</span>
								) : null}
								{address.aliases.map((alias) => (
									<span
										key={alias.email}
										className="border-border bg-hover flex h-6 max-w-full items-center gap-1 rounded-md border pr-0.5 pl-2 text-[12.5px]"
									>
										<span className="truncate">{alias.email}</span>
										<button
											type="button"
											aria-label={`Remove alias ${alias.email}`}
											onClick={() =>
												setAliases.mutate({
													id: address.id,
													aliases: address.aliases
														.filter((a) => a.email !== alias.email)
														.map(({ name, domainId }) => ({ name, domainId })),
												})
											}
											className="text-subtle hover:bg-active hover:text-foreground grid size-4 place-items-center rounded"
										>
											<X className="size-3" />
										</button>
									</span>
								))}
							</div>
							<span className="text-muted-foreground tabular-nums max-md:hidden">
								{formatBytes(address.usedBytes)}
							</span>
							<Menu>
								<MenuTrigger
									aria-label={`Actions for ${address.email}`}
									className="focus-ring text-muted-foreground hover:bg-hover hover:text-foreground data-popup-open:bg-hover grid size-7 place-items-center rounded-md max-md:size-10"
								>
									<MoreHorizontal className="size-4" />
								</MenuTrigger>
								<MenuContent align="end">
									<MenuItem
										onClick={() => {
											selectMailbox(address.id);
											router.push("/mail/inbox");
										}}
									>
										<Inbox />
										Open inbox
									</MenuItem>
									<MenuItem
										onClick={() => setDialog({ kind: "alias", address })}
									>
										<Plus />
										Add alias
									</MenuItem>
									<MenuItem
										onClick={() => setDialog({ kind: "picture", address })}
									>
										<ImagePlus />
										Change picture
									</MenuItem>
									<MenuItem
										onClick={() => setDialog({ kind: "rename", address })}
									>
										<Pencil />
										Change display name
									</MenuItem>
									<MenuItem
										onClick={() => setDialog({ kind: "import", address })}
									>
										<HardDriveDownload />
										Import old mail
									</MenuItem>
									<MenuSeparator />
									<MenuItem
										danger
										onClick={() => setDialog({ kind: "delete", address })}
									>
										<Trash2 />
										Delete address
									</MenuItem>
								</MenuContent>
							</Menu>
						</div>
					))}
				</div>
			)}

			{creating && domains.length ? (
				<NewAddressDialog open onOpenChange={setCreating} domains={domains} />
			) : null}
			{dialog?.kind === "alias" ? (
				<AliasDialog
					address={dialog.address}
					domains={domains}
					onClose={() => setDialog(null)}
				/>
			) : null}
			{dialog?.kind === "rename" ? (
				<RenameDialog
					address={dialog.address}
					onClose={() => setDialog(null)}
				/>
			) : null}
			{dialog?.kind === "picture" ? (
				<AvatarEditor
					open
					onOpenChange={(open) => !open && setDialog(null)}
					target={{ kind: "address", id: dialog.address.id }}
					name={dialog.address.displayName}
					seed={dialog.address.email}
					current={
						addresses.find((a) => a.id === dialog.address.id)?.image ?? null
					}
					onChanged={() => refresh()}
				/>
			) : null}
			{dialog?.kind === "import" ? (
				<ImportDialog
					address={dialog.address}
					onClose={() => setDialog(null)}
				/>
			) : null}
			{dialog?.kind === "delete" ? (
				<DeleteDialog
					address={dialog.address}
					onClose={() => setDialog(null)}
				/>
			) : null}
		</Page>
	);
}

export default function AddressesPage() {
	return (
		<Suspense>
			<Addresses />
		</Suspense>
	);
}

"use client";

import { cn } from "@mail/ui/lib/utils";
import { ArrowRight, Check, Info, Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { BigButton, controlClass, FormError } from "@/components/form";
import { ease, useReducedMotion } from "@/components/motion";
import { Avatar } from "@/components/ui";
import { client } from "@/utils/orpc";

import { type AddressDraft, useFlow } from "../flow";
import { Note, StepFrame } from "../frame";
import { LOCAL_PART, slugLocal } from "../model";

type RowState =
	| { kind: "idle" }
	| { kind: "saving" }
	| { kind: "failed"; message: string };

const newDraft = (local: string, name: string): AddressDraft => ({
	id: crypto.randomUUID(),
	local,
	name,
});

export function AddressesStep() {
	const { facts, drafts, setDrafts, go, back, refresh } = useFlow();
	const reduce = useReducedMotion();
	const domain = facts.domain;
	const rows = drafts.addresses;
	const [states, setStates] = useState<Record<string, RowState>>({});
	const [problem, setProblem] = useState<{
		title: string;
		body: string;
	} | null>(null);
	const [saving, setSaving] = useState(false);
	const [checked, setChecked] = useState(false);

	const first = slugLocal(facts.user.firstName);
	const existing = new Set(
		facts.addresses.map((address) => address.email.split("@")[0]),
	);
	const room = Math.max(
		0,
		facts.limits.maxAddresses - facts.limits.addressesUsed - rows.length,
	);

	// Start with one address to fill in: their first name, or hello@. Only on
	// arrival: rows emptied by creating them must not seed a new one.
	const seeded = useRef(false);
	useEffect(() => {
		if (seeded.current) return;
		seeded.current = true;
		if (rows.length || facts.addresses.length) return;
		setDrafts((current) => ({
			...current,
			addresses: [
				newDraft(
					first && LOCAL_PART.test(first) ? first : "hello",
					facts.user.name,
				),
			],
		}));
	}, [rows.length, facts.addresses.length, first, facts.user.name, setDrafts]);

	if (!domain) return null;

	const taken = new Set([...existing, ...rows.map((row) => row.local)]);
	const suggestions = [...new Set(["hello", first, "team", "support"])]
		.filter((local) => local && LOCAL_PART.test(local) && !taken.has(local))
		.slice(0, 4);

	const update = (id: string, patch: Partial<AddressDraft>) => {
		setStates((current) => ({ ...current, [id]: { kind: "idle" } }));
		setDrafts((current) => ({
			...current,
			addresses: current.addresses.map((row) =>
				row.id === id ? { ...row, ...patch } : row,
			),
		}));
	};
	const add = (local = "") =>
		setDrafts((current) => ({
			...current,
			addresses: [...current.addresses, newDraft(local, facts.user.name)],
		}));
	const remove = (id: string) =>
		setDrafts((current) => ({
			...current,
			addresses: current.addresses.filter((row) => row.id !== id),
		}));

	const problemFor = (row: AddressDraft) => {
		if (!row.local) return "Add the part before the @.";
		if (!LOCAL_PART.test(row.local))
			return "Use letters, numbers, dots, dashes or underscores.";
		if (existing.has(row.local)) return "You already have this address.";
		if (rows.filter((other) => other.local === row.local).length > 1)
			return "This address is in the list twice.";
		if (!row.name.trim()) return "Add the name people will see.";
		return null;
	};

	const submit = async () => {
		setChecked(true);
		setProblem(null);
		if (rows.length === 0) {
			if (facts.addresses.length) go("dns");
			else
				setProblem({
					title: "No addresses yet",
					body: "Add at least one address for mail to arrive at.",
				});
			return;
		}
		if (rows.some(problemFor)) return;
		setSaving(true);
		const failed: string[] = [];
		for (const row of rows) {
			setStates((current) => ({ ...current, [row.id]: { kind: "saving" } }));
			try {
				await client.addresses.create({
					name: row.local,
					domainId: domain.id,
					displayName: row.name.trim(),
				});
				setDrafts((current) => ({
					...current,
					addresses: current.addresses.filter((other) => other.id !== row.id),
				}));
			} catch (error) {
				failed.push(row.id);
				setStates((current) => ({
					...current,
					[row.id]: {
						kind: "failed",
						message:
							error instanceof Error ? error.message : "Couldn't create it.",
					},
				}));
			}
		}
		await refresh();
		setSaving(false);
		if (failed.length === 0) go("dns");
		else if (failed.length < rows.length)
			setProblem({
				title: "Not all of them were created",
				body: "The others are ready. Fix the ones marked below and try again, or remove them to carry on.",
			});
	};

	const migrating =
		domain.providers.mail && !domain.providers.mail.here
			? domain.providers.mail.name
			: null;

	return (
		<StepFrame
			title="Create your addresses"
			description={
				<>
					Mail for{" "}
					<span className="text-foreground font-medium">{domain.name}</span>{" "}
					lands in these. Each one gets its own inbox; you can add more and
					aliases later.
				</>
			}
			onBack={back}
			onSubmit={() => void submit()}
			footer={
				<BigButton type="submit" loading={saving}>
					{rows.length > 1
						? `Create ${rows.length} addresses`
						: rows.length === 1
							? "Create address"
							: "Continue"}
					<ArrowRight />
				</BigButton>
			}
		>
			{migrating ? (
				<Note icon={<Info />} title={`Coming from ${migrating}?`}>
					Create the same addresses you have at {migrating} now. Mail keeps
					going there until you switch the DNS in the next step, so nothing
					bounces in between.
				</Note>
			) : null}

			<ul className="flex flex-col gap-2.5">
				{facts.addresses.map((address) => (
					<li
						key={address.id}
						className="border-border bg-panel flex items-center gap-3 rounded-xl border px-3.5 py-3"
					>
						<Avatar name={address.displayName} seed={address.email} size={28} />
						<div className="min-w-0 flex-1">
							<p className="truncate text-[14px] font-medium">
								{address.email}
							</p>
							<p className="text-muted-foreground truncate text-[12.5px]">
								{address.displayName}
							</p>
						</div>
						<span className="bg-success/12 text-success inline-flex h-6 items-center gap-1 rounded-md px-2 text-[12px] font-medium">
							<Check className="size-3" strokeWidth={2.75} />
							Created
						</span>
					</li>
				))}
				<AnimatePresence initial={false}>
					{rows.map((row, index) => {
						const state = states[row.id] ?? { kind: "idle" };
						const issue = checked ? problemFor(row) : null;
						const message = state.kind === "failed" ? state.message : issue;
						return (
							<motion.li
								key={row.id}
								initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
								animate={{ opacity: 1, height: "auto" }}
								exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
								transition={{ duration: 0.26, ease }}
								className="overflow-hidden"
							>
								<div
									className={cn(
										"border-border bg-panel rounded-xl border p-3",
										message && "border-destructive/40",
									)}
								>
									<div className="flex items-start gap-2">
										<div className="grid min-w-0 flex-1 gap-2">
											{/* One control that reads as the whole address. */}
											<div
												className={cn(
													controlClass,
													"focus-within:border-ring flex items-center gap-0 px-0 focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--ring)_18%,transparent)]",
													message && "border-destructive",
												)}
											>
												<label htmlFor={`${row.id}-local`} className="sr-only">
													Address {index + 1}, before @{domain.name}
												</label>
												<input
													id={`${row.id}-local`}
													value={row.local}
													autoFocus={index === rows.length - 1 && index > 0}
													disabled={state.kind === "saving"}
													autoCapitalize="none"
													spellCheck={false}
													placeholder="name"
													aria-invalid={message ? true : undefined}
													aria-describedby={
														message ? `${row.id}-error` : undefined
													}
													onChange={(event) =>
														update(row.id, {
															local: event.target.value
																.toLowerCase()
																.replace(/\s/g, ""),
														})
													}
													size={Math.max(row.local.length, 4)}
													className="h-full max-w-[60%] min-w-[4ch] shrink-0 bg-transparent pl-3.5 font-medium outline-none"
												/>
												<span className="text-muted-foreground min-w-0 truncate pr-3.5">
													@{domain.name}
												</span>
											</div>
											<label className="flex items-center gap-3">
												<span className="text-muted-foreground w-[4.5rem] shrink-0 text-[13px]">
													Shown as
												</span>
												<input
													value={row.name}
													disabled={state.kind === "saving"}
													placeholder="Name people see"
													onChange={(event) =>
														update(row.id, { name: event.target.value })
													}
													className={cn(controlClass, "h-10 text-[14px]")}
												/>
											</label>
										</div>
										<button
											type="button"
											aria-label={`Remove ${row.local || "this"} address`}
											onClick={() => remove(row.id)}
											disabled={state.kind === "saving"}
											className="focus-ring text-muted-foreground hover:bg-hover hover:text-foreground grid size-11 shrink-0 place-items-center rounded-lg disabled:opacity-50"
										>
											<X className="size-4" />
										</button>
									</div>
									{message ? (
										<p
											id={`${row.id}-error`}
											className="text-destructive mt-2 px-0.5 text-[13px]"
										>
											{message}
										</p>
									) : null}
								</div>
							</motion.li>
						);
					})}
				</AnimatePresence>
			</ul>

			<div className="flex flex-wrap items-center gap-2">
				{room > 0 ? (
					<>
						{suggestions.map((local) => (
							<button
								key={local}
								type="button"
								onClick={() => add(local)}
								className="focus-ring border-border bg-panel hover:bg-hover inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13.5px] transition-colors"
							>
								<Plus className="text-muted-foreground size-3.5" />
								{local}@
							</button>
						))}
						<button
							type="button"
							onClick={() => add()}
							className="focus-ring text-muted-foreground hover:text-foreground hover:bg-hover inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px]"
						>
							<Plus className="size-3.5" />
							Another
						</button>
					</>
				) : (
					<p className="text-muted-foreground text-[13px]">
						That's all {facts.limits.maxAddresses} addresses your plan includes.
						You can give each one aliases later.
					</p>
				)}
			</div>

			<FormError title={problem?.title}>{problem?.body ?? null}</FormError>
		</StepFrame>
	);
}

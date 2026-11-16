"use client";

import {
	AtSign,
	Check,
	Globe,
	Inbox,
	type LucideIcon,
	Plus,
	ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";

import { InboxPreview } from "./preview";

const STEP_MS = 4500;

type Step = { id: string; label: string; icon: LucideIcon; tint: string };

const STEPS: Step[] = [
	{ id: "domain", label: "Add your domain", icon: Globe, tint: "bg-[#3b6ef5]" },
	{ id: "dns", label: "Verify DNS", icon: ShieldCheck, tint: "bg-[#8b5cf6]" },
	{
		id: "address",
		label: "Create addresses",
		icon: AtSign,
		tint: "bg-[#f0782d]",
	},
	{ id: "inbox", label: "Inbox", icon: Inbox, tint: "bg-[#2fa36b]" },
];

/** The window frame shared by the setup steps. */
function Window({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<div className="border-border bg-panel flex h-full flex-col overflow-hidden rounded-xl border text-left text-[12.5px] shadow-[0_30px_80px_-20px_rgb(0_0_0/0.35)]">
			<div className="border-border flex h-11 shrink-0 items-center gap-2 border-b px-4">
				<span className="flex gap-1.5">
					<span className="bg-active size-2.5 rounded-full" />
					<span className="bg-active size-2.5 rounded-full" />
					<span className="bg-active size-2.5 rounded-full" />
				</span>
				<span className="text-muted-foreground ml-3 font-medium">{title}</span>
			</div>
			<div className="min-h-0 flex-1 p-5 md:p-7">{children}</div>
		</div>
	);
}

function Status({
	delay,
	children,
}: {
	delay: number;
	children: React.ReactNode;
}) {
	return (
		<span
			className="bg-success/15 text-success inline-flex h-5 items-center gap-1.5 rounded px-1.5 font-sans text-[11px] font-medium"
			style={{
				animation: `status-in 0.5s ${delay}ms cubic-bezier(.2,.7,.2,1) both`,
			}}
		>
			<Check className="size-3" strokeWidth={2.5} />
			{children}
		</span>
	);
}

function DomainStep() {
	return (
		<Window title="Domains">
			<div className="mx-auto flex h-full max-w-[560px] flex-col gap-5">
				<div>
					<p className="text-[18px] font-semibold tracking-tight">
						Add a domain
					</p>
					<p className="text-muted-foreground mt-1 text-[13px]">
						Use a domain you already own. It stays with your registrar.
					</p>
				</div>
				<div className="border-ring flex h-11 items-center rounded-lg border px-3.5 text-[14px] shadow-[0_0_0_3px_color-mix(in_oklab,var(--brand)_18%,transparent)]">
					studio.co
					<span className="bg-foreground ml-0.5 h-4 w-px animate-pulse" />
				</div>
				<div className="border-border rounded-lg border">
					<div className="border-border text-muted-foreground bg-hover grid grid-cols-[52px_1fr_1.6fr] gap-3 border-b px-3.5 py-2 text-[11.5px] font-medium">
						<span>Type</span>
						<span>Name</span>
						<span>Value</span>
					</div>
					<div className="grid grid-cols-[52px_1fr_1.6fr] gap-3 px-3.5 py-2.5 font-mono text-[11.5px]">
						<span className="font-medium">TXT</span>
						<span className="text-muted-foreground truncate">
							_seefun-verify
						</span>
						<span className="text-muted-foreground truncate">
							seefun-verify=7c1e9a…
						</span>
					</div>
				</div>
				<div className="bg-primary text-primary-foreground flex h-9 w-fit items-center gap-2 rounded-lg px-3.5 text-[13px] font-medium">
					<Plus className="size-3.5" />
					Add domain
				</div>
			</div>
		</Window>
	);
}

const RECORDS = [
	["MX", "@", "mx.seefun.dev"],
	["TXT", "@", "v=spf1 mx -all"],
	["TXT", "v1-ed25519._domainkey", "v=DKIM1; k=ed25519; p=x/Et0M…"],
	["TXT", "_dmarc", "v=DMARC1; p=reject"],
] as const;

function DnsStep() {
	return (
		<Window title="Domains · studio.co">
			<div className="mx-auto flex h-full max-w-[680px] flex-col gap-4">
				<div className="flex items-center gap-3">
					<span className="border-border bg-hover text-muted-foreground grid size-9 place-items-center rounded-lg border">
						<Globe className="size-4" />
					</span>
					<div>
						<p className="text-[15px] font-semibold tracking-tight">
							studio.co
						</p>
						<p className="text-muted-foreground text-[12px]">
							Checked against live DNS
						</p>
					</div>
					<span className="ml-auto">
						<Status delay={2300}>Verified</Status>
					</span>
				</div>
				<div className="border-border overflow-hidden rounded-lg border">
					{RECORDS.map(([type, name, value], index) => (
						<div
							key={`${type}${name}`}
							className="border-border grid grid-cols-[44px_minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-3 border-b px-3.5 py-2.5 font-mono text-[11.5px] last:border-b-0"
						>
							<span className="font-medium">{type}</span>
							<span className="text-muted-foreground truncate">{name}</span>
							<span className="text-muted-foreground truncate">{value}</span>
							<Status delay={500 + index * 420}>Verified</Status>
						</div>
					))}
				</div>
			</div>
		</Window>
	);
}

const ADDRESSES = [
	{
		email: "hello@studio.co",
		name: "Studio",
		aliases: ["sales@", "press@"],
		hue: 250,
	},
	{ email: "maya@studio.co", name: "Maya Okafor", aliases: [], hue: 160 },
	{
		email: "billing@studio.co",
		name: "Billing",
		aliases: ["invoices@"],
		hue: 40,
	},
];

function AddressStep() {
	return (
		<Window title="Addresses">
			<div className="mx-auto flex h-full max-w-[680px] flex-col gap-4">
				<div className="flex items-center">
					<p className="text-[18px] font-semibold tracking-tight">Addresses</p>
					<span className="bg-primary text-primary-foreground ml-auto flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium">
						<Plus className="size-3.5" />
						New address
					</span>
				</div>
				<div className="border-border overflow-hidden rounded-lg border">
					{ADDRESSES.map((address, index) => (
						<div
							key={address.email}
							className="border-border flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0"
							style={{
								animation: `rise 0.6s ${200 + index * 260}ms cubic-bezier(.2,.7,.2,1) both`,
							}}
						>
							<span
								className="grid size-8 shrink-0 place-items-center rounded-md text-[11px] font-semibold"
								style={{
									background: `oklch(0.62 0.11 ${address.hue} / 0.2)`,
									color: `oklch(0.55 0.13 ${address.hue})`,
								}}
							>
								{address.name.slice(0, 1)}
							</span>
							<div className="min-w-0 flex-1">
								<p className="truncate font-medium">{address.email}</p>
								<p className="text-muted-foreground truncate text-[12px]">
									{address.name}
								</p>
							</div>
							<span className="hidden gap-1 sm:flex">
								{address.aliases.map((alias) => (
									<span
										key={alias}
										className="border-border bg-hover rounded-md border px-1.5 py-0.5 text-[11.5px]"
									>
										{alias}
									</span>
								))}
							</span>
						</div>
					))}
				</div>
			</div>
		</Window>
	);
}

/**
 * The product, shown as the four steps a new customer takes. The steps play
 * on their own and can be picked by hand; hovering pauses them.
 */
export function HeroStage() {
	const [active, setActive] = useState(0);
	const [paused, setPaused] = useState(false);
	const [autoplay, setAutoplay] = useState(false);

	useEffect(() => {
		setAutoplay(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
	}, []);

	useEffect(() => {
		if (!autoplay || paused) return;
		const timer = setTimeout(
			() => setActive((active + 1) % STEPS.length),
			STEP_MS,
		);
		return () => clearTimeout(timer);
	}, [active, paused, autoplay]);

	const step = STEPS[active] as Step;

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: hovering only pauses the autoplay; every step is reachable from its tab
		<div
			className="relative isolate overflow-hidden rounded-b-[28px]"
			onMouseEnter={() => setPaused(true)}
			onMouseLeave={() => setPaused(false)}
			onFocusCapture={() => setPaused(true)}
			onBlurCapture={() => setPaused(false)}
		>
			{/*
			  One wash of colour sits behind the whole shape, so the tab and the
			  stage are a single continuous surface with no seam. The outline is
			  made by covering what is outside it with the page colour: two blocks
			  beside the tab, and small pieces that round the outer corners.
			*/}
			<div aria-hidden className="aurora absolute inset-0" />

			<div className="relative flex h-[54px]">
				<div
					aria-hidden
					className="bg-background min-w-3 flex-1 rounded-br-[20px] shadow-[0_0_0_1px_var(--background)] max-sm:hidden"
				/>
				<div className="relative max-w-[calc(100%-24px)] min-w-0 max-sm:w-full max-sm:max-w-none">
					<span
						aria-hidden
						className="absolute top-0 left-0 size-[22px] bg-[radial-gradient(circle_at_100%_100%,transparent_21.5px,var(--background)_22px)]"
					/>
					<span
						aria-hidden
						className="absolute top-0 right-0 size-[22px] bg-[radial-gradient(circle_at_0%_100%,transparent_21.5px,var(--background)_22px)]"
					/>
					<div
						role="tablist"
						aria-label="Product tour"
						className="relative flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-2.5 pt-2.5"
					>
						{STEPS.map(({ id, label, icon: Icon, tint }, index) => {
							const selected = index === active;
							return (
								<button
									key={id}
									type="button"
									role="tab"
									id={`tour-tab-${id}`}
									aria-selected={selected}
									aria-controls="tour-panel"
									onClick={() => setActive(index)}
									className={`focus-ring relative flex h-9 shrink-0 items-center gap-2 overflow-hidden rounded-xl px-3 text-[13px] font-medium whitespace-nowrap transition-all duration-300 ${
										selected
											? "bg-panel text-foreground shadow-[0_4px_16px_rgb(0_0_0/0.12)]"
											: "bg-panel/45 text-foreground/75 hover:bg-panel/70 backdrop-blur-md"
									}`}
								>
									<span
										className={`grid size-[18px] place-items-center rounded-[5px] text-white ${tint}`}
									>
										<Icon className="size-3" strokeWidth={2.25} />
									</span>
									<span className={selected ? undefined : "max-sm:sr-only"}>
										{label}
									</span>
									{selected && autoplay ? (
										<span
											key={`${active}-${paused}`}
											aria-hidden
											className="bg-foreground/25 absolute inset-x-3 bottom-[3px] h-[2px] origin-left rounded-full"
											style={{
												animation: paused
													? "none"
													: `step-progress ${STEP_MS}ms linear both`,
												transform: paused ? "scaleX(0)" : undefined,
											}}
										/>
									) : null}
								</button>
							);
						})}
					</div>
				</div>
				<div
					aria-hidden
					className="bg-background min-w-3 flex-1 rounded-bl-[20px] shadow-[0_0_0_1px_var(--background)] max-sm:hidden"
				/>
			</div>

			<div className="relative">
				<span
					aria-hidden
					className="absolute top-0 left-0 size-[28px] bg-[radial-gradient(circle_at_100%_100%,transparent_27.5px,var(--background)_28px)] max-sm:hidden"
				/>
				<span
					aria-hidden
					className="absolute top-0 right-0 size-[28px] bg-[radial-gradient(circle_at_0%_100%,transparent_27.5px,var(--background)_28px)] max-sm:hidden"
				/>
				<div
					role="tabpanel"
					id="tour-panel"
					aria-labelledby={`tour-tab-${step.id}`}
					className="relative mx-auto h-[400px] max-w-[980px] px-4 pt-14 sm:px-8 md:h-[500px] md:px-12 md:pt-16"
				>
					<div
						key={step.id}
						className="animate-in fade-in slide-in-from-bottom-3 h-[calc(100%+40px)] duration-500 [&>*]:h-full"
					>
						{step.id === "domain" ? <DomainStep /> : null}
						{step.id === "dns" ? <DnsStep /> : null}
						{step.id === "address" ? <AddressStep /> : null}
						{step.id === "inbox" ? <InboxPreview /> : null}
					</div>
				</div>
			</div>
		</div>
	);
}

import {
	ArrowRight,
	AtSign,
	Check,
	Command,
	Globe,
	type LucideIcon,
	Search,
	ShieldCheck,
} from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { PRODUCT, Wordmark } from "@/components/brand";
import { AccessForm } from "@/components/landing/access-form";
import { InboxPreview } from "@/components/landing/preview";

import { auth } from "../services";

export const metadata: Metadata = {
	title: `${PRODUCT} · Email on your own domain`,
	description:
		"Mailboxes at your own domain with a fast, keyboard-first inbox. Add your domain, publish a few DNS records, and start writing. Private beta, invite only.",
};

const cta =
	"focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-[14px] font-medium transition-colors";

function Section({
	id,
	eyebrow,
	title,
	lead,
	children,
}: {
	id: string;
	eyebrow: string;
	title: string;
	lead?: string;
	children: React.ReactNode;
}) {
	return (
		<section id={id} className="scroll-mt-20 py-20 md:py-28">
			<div className="mx-auto max-w-[1080px] px-5 md:px-8">
				<p className="text-brand text-[13px] font-medium">{eyebrow}</p>
				<h2 className="mt-3 max-w-[22ch] text-[30px] leading-[1.12] font-semibold tracking-[-0.025em] text-balance md:text-[40px]">
					{title}
				</h2>
				{lead ? (
					<p className="text-muted-foreground mt-4 max-w-[58ch] text-[16px] leading-relaxed text-pretty">
						{lead}
					</p>
				) : null}
				<div className="mt-12">{children}</div>
			</div>
		</section>
	);
}

function Feature({
	icon: Icon,
	title,
	children,
	visual,
	className = "",
}: {
	icon: LucideIcon;
	title: string;
	children: React.ReactNode;
	visual?: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			className={`border-border bg-panel flex flex-col gap-6 overflow-hidden rounded-2xl border p-6 md:p-7 ${className}`}
		>
			<div>
				<Icon className="text-brand size-[18px]" />
				<h3 className="mt-4 text-[16px] font-semibold tracking-tight">
					{title}
				</h3>
				<p className="text-muted-foreground mt-2 max-w-[44ch] text-[14px] leading-relaxed">
					{children}
				</p>
			</div>
			{visual ? <div className="mt-auto">{visual}</div> : null}
		</div>
	);
}

function Key({ children }: { children: React.ReactNode }) {
	return (
		<kbd className="border-border bg-hover text-muted-foreground inline-flex h-7 min-w-7 items-center justify-center rounded-md border px-1.5 font-sans text-[12px] font-medium">
			{children}
		</kbd>
	);
}

const DNS_ROWS = [
	["MX", "@", "mx.seefun.dev"],
	["TXT", "@", "v=spf1 mx -all"],
	["TXT", "_dmarc", "v=DMARC1; p=reject"],
] as const;

const SHORTCUTS = [
	["C", "Compose"],
	["E", "Archive"],
	["R", "Reply"],
	["J", "Next"],
	["/", "Search"],
] as const;

const STEPS = [
	{
		title: "Add your domain",
		body: "Type the domain you already own. You keep it where it is registered; nothing gets transferred.",
	},
	{
		title: "Publish the DNS records",
		body: "We show the exact records to copy, and check each one against live DNS so you know when it is right.",
	},
	{
		title: "Create addresses and write",
		body: "Make hello@, billing@ or one per person, add aliases, and open the inbox. That is the whole setup.",
	},
];

const INCLUDED = [
	"3 domains",
	"10 addresses",
	"5 GB of storage per address",
	"Unlimited aliases and a catch-all",
	"Spam filtering and signed outgoing mail",
	"Encrypted nightly backups",
];

const FAQ = [
	{
		q: "Do I have to move my domain?",
		a: "No. Your domain stays with your registrar. You add a handful of DNS records that point its mail here, and you can remove them whenever you like.",
	},
	{
		q: "Can I use Apple Mail, Outlook or another mail app?",
		a: `Not yet. Today ${PRODUCT} runs in the browser, on desktop and on your phone. Connecting other mail apps is planned.`,
	},
	{
		q: "Who can read my mail?",
		a: "No ads, no tracking and no scanning to build a profile of you. Mail is stored on our server in Germany and the backups are encrypted. Remote images in messages stay blocked until you choose to load them.",
	},
	{
		q: "What happens when the beta ends?",
		a: "Paid plans will follow. You will hear from us well before anything changes, and you can take your mail with you if the plans are not for you.",
	},
	{
		q: "How do I get in?",
		a: "Request access below. We invite people in small groups, so each domain gets set up properly and mail from everyone keeps a good reputation.",
	},
];

export default async function LandingPage() {
	const session = await auth.api.getSession({ headers: await headers() });
	const signedIn = Boolean(session?.user);

	return (
		<div className="bg-background relative min-h-svh overflow-x-clip">
			{/* One soft light behind the hero; everything else stays flat. */}
			<div
				aria-hidden
				className="pointer-events-none absolute inset-x-0 top-0 h-[720px] bg-[radial-gradient(60%_60%_at_50%_0%,color-mix(in_oklab,var(--brand)_22%,transparent),transparent_70%)]"
			/>

			<header className="border-border/60 bg-background/70 sticky top-0 z-30 border-b backdrop-blur-xl">
				<nav
					aria-label="Main"
					className="mx-auto flex h-14 max-w-[1080px] items-center gap-8 px-5 md:px-8"
				>
					<Link href="/" className="focus-ring rounded-md">
						<Wordmark />
					</Link>
					<div className="text-muted-foreground hidden items-center gap-6 text-[13.5px] md:flex">
						<a
							href="#features"
							className="hover:text-foreground transition-colors"
						>
							Features
						</a>
						<a href="#how" className="hover:text-foreground transition-colors">
							How it works
						</a>
						<a
							href="#pricing"
							className="hover:text-foreground transition-colors"
						>
							Pricing
						</a>
						<a href="#faq" className="hover:text-foreground transition-colors">
							FAQ
						</a>
					</div>
					<div className="ml-auto flex items-center gap-2">
						{signedIn ? (
							<Link
								href="/mail/inbox"
								className={`${cta} bg-primary text-primary-foreground h-8 px-3 text-[13px] hover:opacity-90`}
							>
								Open inbox
							</Link>
						) : (
							<>
								<Link
									href="/login"
									className={`${cta} text-muted-foreground hover:text-foreground h-8 px-3 text-[13px]`}
								>
									Sign in
								</Link>
								<a
									href="#access"
									className={`${cta} bg-primary text-primary-foreground h-8 px-3 text-[13px] hover:opacity-90`}
								>
									Request access
								</a>
							</>
						)}
					</div>
				</nav>
			</header>

			<main className="relative">
				{/* Hero */}
				<section className="mx-auto max-w-[1080px] px-5 pt-20 text-center md:px-8 md:pt-28">
					<p className="border-border bg-panel/60 text-muted-foreground mx-auto inline-flex h-7 items-center gap-2 rounded-full border px-3 text-[12.5px]">
						<span className="bg-success size-1.5 rounded-full" />
						Private beta · invite only
					</p>
					<h1 className="mx-auto mt-6 max-w-[16ch] text-[42px] leading-[1.04] font-semibold tracking-[-0.035em] text-balance md:text-[68px]">
						Email on your own domain, without the weight.
					</h1>
					<p className="text-muted-foreground mx-auto mt-6 max-w-[54ch] text-[17px] leading-relaxed text-pretty md:text-[18px]">
						{PRODUCT} gives you and your team mailboxes at your domain, in an
						inbox built to be fast and quiet. Add your domain, publish a few DNS
						records, and start writing.
					</p>
					<div className="mt-9 flex flex-wrap items-center justify-center gap-3">
						<a
							href="#access"
							className={`${cta} bg-primary text-primary-foreground hover:opacity-90`}
						>
							Request access
							<ArrowRight className="size-4" />
						</a>
						<a
							href="#how"
							className={`${cta} border-border bg-hover hover:bg-active text-foreground border`}
						>
							See how it works
						</a>
					</div>

					<div className="relative mx-auto mt-16 max-w-[1000px] md:mt-20">
						<div className="[mask-image:linear-gradient(to_bottom,black_72%,transparent)]">
							<InboxPreview />
						</div>
					</div>
				</section>

				{/* Features */}
				<Section
					id="features"
					eyebrow="Features"
					title="Everything you need from email, and nothing that slows it down."
					lead="A focused set of things done properly: your own addresses, mail that arrives, and an inbox you can run from the keyboard."
				>
					<div className="grid gap-4 md:grid-cols-6">
						<Feature
							icon={Globe}
							title="Your domain, set up in minutes"
							className="md:col-span-4"
							visual={
								<div className="border-border overflow-hidden rounded-lg border text-[12px]">
									{DNS_ROWS.map(([type, name, value]) => (
										<div
											key={`${type}${name}`}
											className="border-border grid grid-cols-[44px_70px_minmax(0,1fr)_auto] items-center gap-3 border-b px-3 py-2 font-mono last:border-b-0"
										>
											<span className="font-medium">{type}</span>
											<span className="text-muted-foreground">{name}</span>
											<span className="text-muted-foreground truncate">
												{value}
											</span>
											<span className="bg-success/15 text-success inline-flex h-5 items-center gap-1.5 rounded px-1.5 font-sans text-[11px] font-medium">
												<span className="size-1.5 rounded-full bg-current" />
												Verified
											</span>
										</div>
									))}
								</div>
							}
						>
							Copy the records we give you into your DNS provider. Each one is
							checked against live DNS, so you see exactly what is done and what
							is still missing.
						</Feature>

						<Feature
							icon={Command}
							title="Built for the keyboard"
							className="md:col-span-2"
							visual={
								<div className="flex flex-wrap gap-x-4 gap-y-2.5">
									{SHORTCUTS.map(([key, label]) => (
										<span
											key={key}
											className="text-muted-foreground flex items-center gap-2 text-[13px]"
										>
											<Key>{key}</Key>
											{label}
										</span>
									))}
								</div>
							}
						>
							Write, reply, archive and move through your mail without reaching
							for the mouse. A command menu finds everything else.
						</Feature>

						<Feature
							icon={AtSign}
							title="Addresses and aliases"
							className="md:col-span-2"
						>
							Give each person an address, add aliases like sales@ that land in
							the same inbox, and catch mail sent to names that do not exist.
						</Feature>

						<Feature
							icon={ShieldCheck}
							title="Mail that arrives"
							className="md:col-span-2"
						>
							Outgoing mail is signed for your domain with DKIM, and SPF and
							DMARC are set up with you, so other providers can trust what you
							send.
						</Feature>

						<Feature
							icon={Search}
							title="Quiet by default"
							className="md:col-span-2"
						>
							Spam is filtered before it reaches you, tracking images stay
							blocked until you allow them, and search runs across all of your
							mail.
						</Feature>
					</div>
				</Section>

				{/* How it works */}
				<Section
					id="how"
					eyebrow="How it works"
					title="From your domain to a working inbox in three steps."
				>
					<ol className="grid gap-4 md:grid-cols-3">
						{STEPS.map((step, index) => (
							<li
								key={step.title}
								className="border-border relative rounded-2xl border p-6 md:p-7"
							>
								<span className="text-subtle font-mono text-[12px]">
									0{index + 1}
								</span>
								<h3 className="mt-6 text-[16px] font-semibold tracking-tight">
									{step.title}
								</h3>
								<p className="text-muted-foreground mt-2 text-[14px] leading-relaxed">
									{step.body}
								</p>
							</li>
						))}
					</ol>
				</Section>

				{/* Pricing */}
				<Section
					id="pricing"
					eyebrow="Pricing"
					title="Free while we are in private beta."
					lead="Everything is included for the people we invite. Paid plans come later, and you will hear from us well before anything changes."
				>
					<div className="border-border bg-panel grid gap-8 rounded-2xl border p-6 md:grid-cols-[1fr_1.2fr] md:p-10">
						<div>
							<p className="text-muted-foreground text-[13px] font-medium">
								Private beta
							</p>
							<p className="mt-3 flex items-baseline gap-2">
								<span className="text-[48px] leading-none font-semibold tracking-[-0.03em]">
									$0
								</span>
								<span className="text-muted-foreground text-[14px]">
									during the beta
								</span>
							</p>
							<a
								href="#access"
								className={`${cta} bg-primary text-primary-foreground mt-8 hover:opacity-90`}
							>
								Request access
							</a>
						</div>
						<ul className="grid content-start gap-3 text-[14px] sm:grid-cols-2">
							{INCLUDED.map((item) => (
								<li key={item} className="flex items-start gap-2.5">
									<Check
										className="text-success mt-0.5 size-4 shrink-0"
										strokeWidth={2.25}
									/>
									{item}
								</li>
							))}
						</ul>
					</div>
				</Section>

				{/* FAQ */}
				<Section id="faq" eyebrow="FAQ" title="Questions people ask first.">
					<div className="border-border divide-border max-w-[760px] divide-y rounded-2xl border">
						{FAQ.map(({ q, a }) => (
							<details key={q} className="group px-6 py-1">
								<summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-4 rounded py-4 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
									{q}
									<span
										aria-hidden
										className="text-subtle text-[20px] leading-none font-light transition-transform group-open:rotate-45"
									>
										+
									</span>
								</summary>
								<p className="text-muted-foreground max-w-[62ch] pb-5 text-[14px] leading-relaxed">
									{a}
								</p>
							</details>
						))}
					</div>
				</Section>

				{/* Access */}
				<section id="access" className="scroll-mt-20 pb-24 md:pb-32">
					<div className="mx-auto max-w-[560px] px-5 text-center md:px-8">
						<h2 className="text-[30px] leading-[1.12] font-semibold tracking-[-0.025em] text-balance md:text-[40px]">
							Put your domain to work.
						</h2>
						<p className="text-muted-foreground mx-auto mt-4 max-w-[44ch] text-[16px] leading-relaxed">
							Tell us where to send your invite. It takes a few minutes to set
							up once you are in.
						</p>
						<div className="mt-8">
							<AccessForm />
						</div>
					</div>
				</section>
			</main>

			<footer className="border-border border-t">
				<div className="text-muted-foreground mx-auto flex max-w-[1080px] flex-wrap items-center gap-x-6 gap-y-3 px-5 py-8 text-[13px] md:px-8">
					<Wordmark className="text-foreground" />
					<span>Email on your own domain.</span>
					<span className="ml-auto flex items-center gap-6">
						<Link
							href="/login"
							className="hover:text-foreground transition-colors"
						>
							Sign in
						</Link>
						<span>© {new Date().getFullYear()}</span>
					</span>
				</div>
			</footer>
		</div>
	);
}

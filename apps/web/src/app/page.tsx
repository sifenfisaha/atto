import { ArrowRight, Check } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { PRODUCT, Wordmark } from "@/components/brand";
import { AccessForm } from "@/components/landing/access-form";
import { HeroStage } from "@/components/landing/hero-stage";
import { InteractiveGrid } from "@/components/landing/interactive-grid";
import { Reveal } from "@/components/landing/reveal";
import { ThemeToggle } from "@/components/landing/theme-toggle";

import { auth } from "../services";

export const metadata: Metadata = {
	title: `${PRODUCT} · Email hosting for your own domain`,
	description:
		"Email hosting for a domain you already own. Paste a few DNS records, create your addresses, and work from one fast, keyboard-first inbox. Private beta, by invitation.",
};

const button =
	"focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-[14px] font-medium transition-[background-color,opacity,transform] duration-200 active:scale-[0.98]";
const primary = `${button} bg-primary text-primary-foreground hover:opacity-85`;
const outline = `${button} border-border bg-panel text-foreground hover:bg-hover border`;

const HIGHLIGHTS = [
	{
		title: "DNS you can check, not guess",
		body: "We generate every record your domain needs and test each one against live DNS. You see which are in place and which are still missing.",
	},
	{
		title: "One inbox, every address",
		body: "Answer hello@, billing@ and support@ from a single login. Switch between them in a keystroke and pick the address you send from.",
	},
	{
		title: "Aliases and a catch-all",
		body: "Point extra names like sales@ or press@ at an inbox you already have, and collect mail sent to names that don't exist.",
	},
	{
		title: "Signed for your domain",
		body: "Every message leaves DKIM-signed as you. The SPF and DMARC records are part of setup, so receiving servers have what they need to trust it.",
	},
];

const SHORTCUTS = [
	["C", "Compose"],
	["E", "Archive"],
	["R", "Reply"],
	["J", "Next"],
	["K", "Previous"],
	["/", "Search"],
] as const;

const STEPS = [
	{
		title: "Prove the domain is yours",
		body: "Add one TXT record where your domain is registered. The domain stays there; nothing is transferred.",
	},
	{
		title: "Point its mail here",
		body: "Copy the MX, SPF, DKIM and DMARC records we generate. Each is marked verified as soon as it resolves.",
	},
	{
		title: "Create your addresses",
		body: "Add hello@, billing@ or your own name and open the inbox. Mail arrives as soon as the MX record is live.",
	},
];

const INCLUDED = [
	"3 domains",
	"10 addresses",
	"5 GB of storage per address",
	"50 aliases per address, plus a catch-all",
	"Spam filtering and DKIM signing",
	"Encrypted backups every night",
];

const FAQ = [
	{
		q: "Do I have to transfer my domain?",
		a: "No. It stays with your registrar. You add DNS records that route its mail here, and removing them undoes it.",
	},
	{
		q: "Can I use Apple Mail, Outlook or the Gmail app?",
		a: `Not yet. ${PRODUCT} works in the browser, on desktop and on a phone. IMAP and SMTP access for other mail apps is on the roadmap.`,
	},
	{
		q: "Can each person on my team have their own login?",
		a: "Not yet. A workspace has one login today, which can hold up to 10 addresses. Separate logins for teammates are planned.",
	},
	{
		q: "Where is my mail stored, and who can read it?",
		a: "On our server in Nuremberg, Germany, with encrypted backups taken every night. We don't show ads, sell data or scan your mail to profile you. As with any email host, the operator has technical access to the server; we don't use it to read your mail.",
	},
	{
		q: "Are there sending limits?",
		a: `Yes. Each address can write to 200 people a day, and a single message to 50. During a workspace's first week the daily limit is 50. ${PRODUCT} is for conversations, not newsletters or bulk sending.`,
	},
	{
		q: "What isn't built yet?",
		a: "Rich-text formatting (messages are plain text), access from other mail apps, separate logins for teammates, and calendars and contacts.",
	},
	{
		q: "What happens after the beta?",
		a: "Paid plans. We'll announce pricing well before it applies.",
	},
];

function Heading({
	children,
	className = "",
}: {
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<h2
			className={`text-[32px] leading-[1.1] font-medium tracking-[-0.03em] text-balance md:text-[44px] ${className}`}
		>
			{children}
		</h2>
	);
}

export default async function LandingPage() {
	const session = await auth.api.getSession({ headers: await headers() });
	const signedIn = Boolean(session?.user);

	return (
		<div className="bg-background relative min-h-svh overflow-x-clip">
			<InteractiveGrid className="absolute inset-x-0 top-0 h-[760px] w-full" />

			<header className="bg-background/75 sticky top-0 z-30 backdrop-blur-xl">
				<nav
					aria-label="Main"
					className="mx-auto grid h-16 max-w-[1180px] grid-cols-[auto_1fr_auto] items-center gap-6 px-5 md:px-8"
				>
					<Link
						href="/"
						className="focus-ring flex h-10 items-center rounded-md"
					>
						<Wordmark className="text-[15px]" />
					</Link>
					<div className="text-foreground/80 hidden items-center justify-center gap-8 text-[14px] md:flex">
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
					<div className="col-start-3 flex items-center gap-2">
						<ThemeToggle />
						{signedIn ? (
							<Link
								href="/mail/inbox"
								className={`${primary} h-9 px-3.5 text-[13.5px]`}
							>
								Open inbox
							</Link>
						) : (
							<>
								<Link
									href="/login"
									className={`${outline} h-9 px-3.5 text-[13.5px]`}
								>
									Log in
								</Link>
								<a
									href="#access"
									className={`${primary} h-9 px-3.5 text-[13.5px] max-sm:hidden`}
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
				<section className="mx-auto max-w-[1180px] px-5 pt-12 text-center md:px-8 md:pt-16">
					<h1
						className="rise mx-auto max-w-[900px] text-[34px] leading-[1.28] font-medium tracking-[-0.035em] text-balance md:text-[58px] md:leading-[1.24]"
						style={{ "--delay": "80ms" } as React.CSSProperties}
					>
						<span className="whitespace-nowrap">
							Email at{" "}
							<span className="aurora aurora-chip inline-block rounded-[12px] px-3 pb-[0.07em] leading-[1.12] font-semibold italic md:rounded-[16px] md:px-4">
								your domain.
							</span>
						</span>{" "}
						<span className="aurora aurora-chip inline-block rounded-[12px] px-3 pb-[0.07em] leading-[1.12] font-semibold italic [animation-delay:-6s] md:rounded-[16px] md:px-4">
							Set up in minutes.
						</span>
					</h1>
					<p
						className="rise text-muted-foreground mx-auto mt-5 max-w-[60ch] text-[16px] leading-relaxed text-pretty md:text-[18px]"
						style={{ "--delay": "180ms" } as React.CSSProperties}
					>
						{PRODUCT} hosts the mailboxes for a domain you already own. Paste a
						few DNS records, create hello@ and billing@, and answer everything
						from one fast inbox.
					</p>
					<div
						className="rise mt-7 flex flex-wrap items-center justify-center gap-3"
						style={{ "--delay": "280ms" } as React.CSSProperties}
					>
						<a href="#access" className={primary}>
							Request access
							<ArrowRight className="size-4" />
						</a>
						<a href="#how" className={outline}>
							See how it works
						</a>
					</div>

					<div
						className="rise mt-12 md:mt-14"
						style={{ "--delay": "420ms" } as React.CSSProperties}
					>
						<HeroStage />
					</div>
				</section>

				{/* Features */}
				<section id="features" className="scroll-mt-24 py-24 md:py-32">
					<div className="mx-auto max-w-[1180px] px-5 md:px-8">
						<Reveal className="flex flex-wrap items-end justify-between gap-6">
							<Heading className="max-w-[16ch]">
								What a small company needs from its email
							</Heading>
							<a href="#access" className={primary}>
								Request access
								<ArrowRight className="size-4" />
							</a>
						</Reveal>

						<div className="mt-14 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
							{HIGHLIGHTS.map((item, index) => (
								<Reveal key={item.title} delay={index * 90}>
									<div className="group border-border hover:border-brand h-full border-l-2 pl-5 transition-colors duration-300">
										<h3 className="text-[16px] leading-snug font-medium tracking-tight">
											{item.title}
										</h3>
										<p className="text-muted-foreground mt-3 text-[14px] leading-relaxed">
											{item.body}
										</p>
									</div>
								</Reveal>
							))}
						</div>

						<Reveal className="mt-16">
							<div className="border-border bg-panel flex flex-col gap-6 rounded-3xl border p-7 md:flex-row md:items-center md:p-10">
								<div className="md:max-w-[38ch]">
									<h3 className="text-[20px] font-medium tracking-tight">
										Keyboard first
									</h3>
									<p className="text-muted-foreground mt-2 text-[14.5px] leading-relaxed">
										Every common action has a single-key shortcut. Ctrl K, or ⌘K
										on a Mac, opens the command menu for everything else.
									</p>
								</div>
								<div className="flex flex-wrap gap-x-5 gap-y-3 md:ml-auto md:max-w-[420px] md:justify-end">
									{SHORTCUTS.map(([key, label]) => (
										<span
											key={key}
											className="text-muted-foreground flex items-center gap-2 text-[13.5px]"
										>
											<kbd className="border-border bg-background text-foreground inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 font-sans text-[13px] font-medium shadow-[0_2px_0_var(--border)]">
												{key}
											</kbd>
											{label}
										</span>
									))}
								</div>
							</div>
						</Reveal>
					</div>
				</section>

				{/* How it works */}
				<section id="how" className="scroll-mt-24 pb-24 md:pb-32">
					<div className="mx-auto max-w-[1180px] px-5 md:px-8">
						<Reveal>
							<Heading className="max-w-[18ch]">Set up in three steps</Heading>
						</Reveal>
						<ol className="mt-14 grid gap-5 md:grid-cols-3">
							{STEPS.map((step, index) => (
								<li key={step.title}>
									<Reveal delay={index * 110} className="h-full">
										<div className="border-border bg-panel h-full rounded-3xl border p-7 transition-transform duration-300 hover:-translate-y-1">
											<span className="bg-primary text-primary-foreground grid size-9 place-items-center rounded-full text-[14px] font-medium">
												{index + 1}
											</span>
											<h3 className="mt-8 text-[18px] font-medium tracking-tight">
												{step.title}
											</h3>
											<p className="text-muted-foreground mt-2 text-[14.5px] leading-relaxed">
												{step.body}
											</p>
										</div>
									</Reveal>
								</li>
							))}
						</ol>
					</div>
				</section>

				{/* Pricing */}
				<section id="pricing" className="scroll-mt-24 pb-24 md:pb-32">
					<div className="mx-auto max-w-[1180px] px-5 md:px-8">
						<Reveal>
							<Heading className="max-w-[14ch]">
								Free during the private beta
							</Heading>
							<p className="text-muted-foreground mt-5 max-w-[58ch] text-[16px] leading-relaxed">
								Every feature is included for the people we invite. Paid plans
								come later, and we will announce pricing well before it applies.
							</p>
						</Reveal>
						<Reveal className="mt-12">
							<div className="border-border bg-panel grid gap-10 rounded-3xl border p-7 md:grid-cols-[1fr_1.2fr] md:p-12">
								<div>
									<p className="text-muted-foreground text-[14px] font-medium">
										Private beta
									</p>
									<p className="mt-4 flex items-baseline gap-2">
										<span className="text-[56px] leading-none font-medium tracking-[-0.04em]">
											$0
										</span>
										<span className="text-muted-foreground text-[14.5px]">
											during the beta
										</span>
									</p>
									<a href="#access" className={`${primary} mt-9`}>
										Request access
									</a>
								</div>
								<ul className="grid content-start gap-3.5 text-[14.5px] sm:grid-cols-2">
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
						</Reveal>
					</div>
				</section>

				{/* FAQ */}
				<section id="faq" className="scroll-mt-24 pb-24 md:pb-32">
					<div className="mx-auto grid max-w-[1180px] gap-10 px-5 md:grid-cols-[1fr_1.4fr] md:px-8">
						<Reveal>
							<Heading className="max-w-[10ch]">
								Questions, answered plainly
							</Heading>
						</Reveal>
						<Reveal delay={100}>
							<div className="border-border divide-border divide-y border-y">
								{FAQ.map(({ q, a }) => (
									<details key={q} className="group">
										<summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-4 rounded py-5 text-[16px] font-medium [&::-webkit-details-marker]:hidden">
											{q}
											<span
												aria-hidden
												className="text-muted-foreground text-[22px] leading-none font-light transition-transform duration-300 group-open:rotate-45"
											>
												+
											</span>
										</summary>
										<p className="text-muted-foreground max-w-[62ch] pb-6 text-[14.5px] leading-relaxed">
											{a}
										</p>
									</details>
								))}
							</div>
						</Reveal>
					</div>
				</section>

				{/* Access */}
				<section id="access" className="scroll-mt-24 px-3 pb-6 md:px-6">
					<Reveal>
						<div className="relative mx-auto max-w-[1420px] overflow-hidden rounded-[28px] px-5 py-16 md:py-24">
							<div aria-hidden className="aurora absolute inset-0" />
							<div className="relative mx-auto max-w-[540px] text-center">
								<h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.03em] text-balance text-[#17171a] md:text-[44px] dark:text-white">
									Get your invite
								</h2>
								<p className="mx-auto mt-4 max-w-[44ch] text-[16px] leading-relaxed text-[#17171a]/75 dark:text-white/75">
									We are onboarding a few domains at a time. Leave your email
									and we will send an invite when there is a slot.
								</p>
								<div className="mt-8 rounded-xl shadow-[0_30px_80px_-20px_rgb(0_0_0/0.35)]">
									<AccessForm />
								</div>
							</div>
						</div>
					</Reveal>
				</section>
			</main>

			<footer>
				<div className="text-muted-foreground mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-10 text-[13.5px] max-sm:flex-col max-sm:items-start md:px-8">
					<Wordmark className="text-foreground" />
					<span>Email hosting for your own domain.</span>
					<span className="flex items-center gap-6 sm:ml-auto">
						<Link
							href="/login"
							className="hover:text-foreground -my-2 py-2 transition-colors"
						>
							Log in
						</Link>
						<span>© {new Date().getFullYear()}</span>
					</span>
				</div>
			</footer>
		</div>
	);
}

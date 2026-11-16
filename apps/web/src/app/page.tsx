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
	title: `${PRODUCT} · Email on your own domain`,
	description:
		"Mailboxes at your own domain with a fast, keyboard-first inbox. Add your domain, publish a few DNS records, and start writing. Private beta, invite only.",
};

const button =
	"focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-[14px] font-medium transition-[background-color,opacity,transform] duration-200 active:scale-[0.98]";
const primary = `${button} bg-primary text-primary-foreground hover:opacity-85`;
const outline = `${button} border-border bg-panel text-foreground hover:bg-hover border`;

const HIGHLIGHTS = [
	{
		title: "Your domain, live in minutes",
		body: "Copy a handful of DNS records. Each one is checked against live DNS, so you see what is done and what is still missing.",
	},
	{
		title: "An inbox built for the keyboard",
		body: "Write, reply, archive and search without reaching for the mouse. A command menu finds everything else.",
	},
	{
		title: "Addresses, aliases and catch-all",
		body: "One address per person, extra names like sales@ that land in the same inbox, and a catch-all for the rest.",
	},
	{
		title: "Mail that gets delivered",
		body: "Outgoing mail is signed for your domain with DKIM, with SPF and DMARC set up alongside you.",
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
						Email on your own domain,{" "}
						<span className="whitespace-nowrap">
							ready in{" "}
							<span className="aurora aurora-chip inline-block rounded-[12px] px-3 leading-[1.12] font-semibold italic md:rounded-[16px] md:px-4">
								minutes.
							</span>
						</span>{" "}
						<span className="aurora aurora-chip inline-block rounded-[12px] px-3 leading-[1.12] font-semibold italic [animation-delay:-6s] md:rounded-[16px] md:px-4">
							Fully yours.
						</span>
					</h1>
					<p
						className="rise text-muted-foreground mx-auto mt-5 max-w-[60ch] text-[16px] leading-relaxed text-pretty md:text-[18px]"
						style={{ "--delay": "180ms" } as React.CSSProperties}
					>
						{PRODUCT} gives you and your team mailboxes at your own domain, in
						an inbox built to be fast and quiet. Add your domain, publish a few
						DNS records, and start writing.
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
								Features that make email on your domain simple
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
										Hands on the keys
									</h3>
									<p className="text-muted-foreground mt-2 text-[14.5px] leading-relaxed">
										Every common action is one key away, and the command menu
										reaches the rest.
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
							<Heading className="max-w-[18ch]">
								From your domain to a working inbox in three steps
							</Heading>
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
								Free while we are in private beta
							</Heading>
							<p className="text-muted-foreground mt-5 max-w-[58ch] text-[16px] leading-relaxed">
								Everything is included for the people we invite. Paid plans come
								later, and you will hear from us well before anything changes.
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
								Questions people ask first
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
									Put your domain to work
								</h2>
								<p className="mx-auto mt-4 max-w-[44ch] text-[16px] leading-relaxed text-[#17171a]/75 dark:text-white/75">
									Tell us where to send your invite. It takes a few minutes to
									set up once you are in.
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
					<span>Email on your own domain.</span>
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

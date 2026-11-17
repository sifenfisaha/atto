import Link from "next/link";

import { Wordmark } from "@/components/brand";
import { ThemeToggle } from "@/components/landing/theme-toggle";
import { SiteFooter } from "@/components/site-footer";
import { APP_URL, LEGAL } from "@/config";

/** Page frame shared by the terms and the privacy policy. */
export function LegalPage({
	title,
	intro,
	children,
}: {
	title: string;
	intro: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<div className="bg-background min-h-svh">
			<header className="bg-background/75 sticky top-0 z-30 backdrop-blur-xl">
				<nav
					aria-label="Main"
					className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-6 px-5 md:px-8"
				>
					<Link
						href="/"
						className="focus-ring flex h-10 items-center rounded-md"
					>
						<Wordmark className="text-[15px]" />
					</Link>
					<div className="flex items-center gap-2">
						<ThemeToggle />
						<a
							href={`${APP_URL}/login`}
							className="focus-ring border-border bg-panel text-foreground hover:bg-hover inline-flex h-9 items-center rounded-lg border px-3.5 text-[13.5px] font-medium transition-colors"
						>
							Log in
						</a>
					</div>
				</nav>
			</header>

			<main className="mx-auto max-w-[720px] px-5 pt-12 pb-20 md:px-8 md:pt-20 md:pb-28">
				<h1 className="text-[34px] leading-[1.15] font-medium tracking-[-0.03em] text-balance md:text-[44px]">
					{title}
				</h1>
				<p className="text-subtle mt-4 text-[13.5px]">
					Last updated {LEGAL.updated}
				</p>
				<div className="text-muted-foreground mt-8 text-[16px] leading-relaxed">
					{intro}
				</div>
				<div className="mt-4">{children}</div>
			</main>

			<SiteFooter />
		</div>
	);
}

/** One section: a heading and the paragraphs or lists under it. */
export function Section({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<section className="border-border text-foreground/85 [&_a]:text-foreground [&_strong]:text-foreground mt-10 border-t pt-10 text-[15px] leading-relaxed [&_a]:underline [&_a]:underline-offset-4 [&_li]:mt-2 [&_p]:mt-4 [&_strong]:font-medium [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:pl-5">
			<h2 className="text-foreground text-[20px] font-medium tracking-tight">
				{title}
			</h2>
			{children}
		</section>
	);
}

/** The contact address, as a link. */
export function Contact() {
	return <a href={`mailto:${LEGAL.contact}`}>{LEGAL.contact}</a>;
}

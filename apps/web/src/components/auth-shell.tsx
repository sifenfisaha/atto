"use client";

import { cn } from "@mail/ui/lib/utils";

import { PRODUCT, SITE_URL, Wordmark } from "./brand";
import { ThemeToggle } from "./stage";

/**
 * The split layout shared by sign-in, sign-up, password reset and the guided
 * setup. On wide screens a stage in the landing page's language sits beside a
 * focused form column; on narrow ones the stage folds into a short band of the
 * same colour that carries the logo, plus whatever `band` adds.
 */
export function SplitShell({
	stage,
	band,
	actions,
	width = "auth",
	children,
}: {
	stage: React.ReactNode;
	/** A compact line of stage content for narrow screens. */
	band?: React.ReactNode;
	/** Buttons for the toolbar, beside the theme toggle. */
	actions?: React.ReactNode;
	width?: "auth" | "flow";
	children: React.ReactNode;
}) {
	return (
		<div className="bg-background min-h-svh lg:grid lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1fr)] lg:gap-3 lg:p-3">
			<aside className="relative isolate hidden overflow-hidden rounded-[24px] lg:sticky lg:top-3 lg:flex lg:h-[calc(100svh-24px)] lg:flex-col">
				<div aria-hidden className="aurora absolute inset-0 -z-10" />
				<div aria-hidden className="stage-grid absolute inset-0 -z-10" />
				<div className="flex h-16 shrink-0 items-center px-8">
					<a
						href={SITE_URL}
						className="focus-ring text-stage-ink -mx-1.5 flex h-10 items-center rounded-md px-1.5"
					>
						<Wordmark className="text-[15px]" />
					</a>
				</div>
				<div className="flex min-h-0 flex-1 flex-col px-8 pt-[clamp(16px,5vh,64px)] pb-8 xl:px-12">
					{stage}
				</div>
			</aside>

			<div className="flex min-h-svh min-w-0 flex-col lg:min-h-0">
				{/* On narrow screens the stage folds into this band. */}
				<div className="relative isolate mx-2 mt-2 overflow-hidden rounded-[20px] lg:hidden">
					<div aria-hidden className="aurora absolute inset-0 -z-10" />
					<div className="flex h-14 items-center gap-2 pr-1.5 pl-4">
						<a
							href={SITE_URL}
							aria-label={`${PRODUCT} home`}
							className="focus-ring text-stage-ink -ml-1.5 flex h-10 items-center rounded-md px-1.5"
						>
							<Wordmark className="text-[15px]" />
						</a>
						<div className="[&_button]:text-stage-ink/75 [&_a]:text-stage-ink/75 ml-auto flex items-center gap-1">
							{actions}
							<ThemeToggle />
						</div>
					</div>
					{band ? <div className="px-4 pb-3">{band}</div> : null}
				</div>

				<div className="hidden h-16 shrink-0 items-center justify-end gap-1 px-4 lg:flex">
					{actions}
					<ThemeToggle />
				</div>

				<main
					className={cn(
						"mx-auto flex w-full flex-1 flex-col px-5 pt-8 pb-10",
						// A form is centred; the setup's steps share one top edge, so
						// moving between them never shifts the heading.
						width === "auth"
							? "max-w-[400px] lg:justify-center lg:pt-0 lg:pb-16"
							: "max-w-[560px] lg:pt-[max(16px,7vh)] lg:pb-16",
					)}
				>
					{children}
				</main>
			</div>
		</div>
	);
}

/** The heading every form in the shell opens with. */
export function FormHeading({
	eyebrow,
	title,
	description,
	focusable,
}: {
	eyebrow?: React.ReactNode;
	title: string;
	description?: React.ReactNode;
	/** Lets the flow move focus to the heading when a new step arrives. */
	focusable?: boolean;
}) {
	return (
		<div className="mb-7">
			{eyebrow ? (
				<p className="text-brand mb-2 text-[13px] font-medium">{eyebrow}</p>
			) : null}
			<h1
				tabIndex={focusable ? -1 : undefined}
				data-step-heading={focusable ? "" : undefined}
				className="text-[clamp(26px,2.3vw,30px)] leading-[1.15] font-medium tracking-[-0.03em] text-balance outline-none"
			>
				{title}
			</h1>
			{description ? (
				<p className="text-muted-foreground mt-2.5 text-[14.5px] leading-relaxed text-pretty">
					{description}
				</p>
			) : null}
		</div>
	);
}

/** Sign-in, sign-up and password pages: the shell with a heading and footer. */
export function AuthShell({
	stage,
	title,
	subtitle,
	children,
	footer,
}: {
	stage: React.ReactNode;
	title: string;
	subtitle: React.ReactNode;
	children: React.ReactNode;
	footer?: React.ReactNode;
}) {
	return (
		<SplitShell stage={stage}>
			<div
				className="rise"
				style={{ "--delay": "60ms" } as React.CSSProperties}
			>
				<FormHeading title={title} description={subtitle} />
				{children}
				{footer ? (
					<p className="text-muted-foreground mt-8 text-[13.5px]">{footer}</p>
				) : null}
			</div>
		</SplitShell>
	);
}

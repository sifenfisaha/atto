import { Logo, PRODUCT, SITE_URL } from "./brand";

/** Centered card layout shared by the sign-in and sign-up pages. */
export function AuthShell({
	title,
	subtitle,
	children,
	footer,
}: {
	title: string;
	subtitle: string;
	children: React.ReactNode;
	footer?: React.ReactNode;
}) {
	return (
		<main className="bg-background grid min-h-svh place-items-center px-4 py-10">
			<div className="w-full max-w-[340px]">
				<div className="mb-8 flex flex-col items-center gap-4 text-center">
					<a
						href={SITE_URL}
						aria-label={`${PRODUCT} home`}
						className="border-border bg-panel focus-ring shadow-pop grid size-11 place-items-center rounded-xl border"
					>
						<Logo className="size-[22px]" />
					</a>
					<div>
						<h1 className="text-[20px] font-semibold tracking-tight">
							{title}
						</h1>
						<p className="text-muted-foreground mt-1 text-[13px]">{subtitle}</p>
					</div>
				</div>
				{children}
				{footer ? (
					<p className="text-muted-foreground mt-6 text-center text-[13px]">
						{footer}
					</p>
				) : null}
			</div>
		</main>
	);
}

import { PRODUCT, SITE_URL } from "@mail/api/plans";
import { cn } from "@mail/ui/lib/utils";

/** The product name and the marketing site's address have one source. */
export { PRODUCT, SITE_URL };

/** The mark: an envelope flap drawn as a single stroke. */
export function Logo({ className }: { className?: string }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			aria-hidden
			className={cn("size-5", className)}
		>
			<rect
				x="2.75"
				y="5.25"
				width="18.5"
				height="13.5"
				rx="3.25"
				stroke="currentColor"
				strokeWidth="1.5"
			/>
			<path
				d="m6.5 9.5 4.1 3.2a2.25 2.25 0 0 0 2.8 0l4.1-3.2"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

export function Wordmark({ className }: { className?: string }) {
	return (
		<span
			className={cn(
				"flex items-center gap-2 text-[14px] font-semibold tracking-tight",
				className,
			)}
		>
			<Logo />
			{PRODUCT}
		</span>
	);
}

import Link from "next/link";

import { Wordmark } from "@/components/brand";
import { APP_URL } from "@/config";

const link = "hover:text-foreground -my-2 py-2 transition-colors";

/** The footer on every page of the site. */
export function SiteFooter() {
	return (
		<footer>
			<div className="text-muted-foreground mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-10 text-[13.5px] max-sm:flex-col max-sm:items-start md:px-8">
				<Wordmark className="text-foreground" />
				<span>Email hosting for your own domain.</span>
				<span className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:ml-auto">
					<Link href="/terms" className={link}>
						Terms
					</Link>
					<Link href="/privacy" className={link}>
						Privacy
					</Link>
					<a href={`${APP_URL}/login`} className={link}>
						Log in
					</a>
					<span>© {new Date().getFullYear()}</span>
				</span>
			</div>
		</footer>
	);
}

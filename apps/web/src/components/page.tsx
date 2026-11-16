"use client";

import { Menu as MenuIcon } from "lucide-react";

import { useApp } from "./app-context";
import { Button } from "./ui";

/** Layout for the management pages: a title bar and a centred column. */
export function Page({
	title,
	description,
	action,
	children,
}: {
	title: string;
	description: string;
	action?: React.ReactNode;
	children: React.ReactNode;
}) {
	const { setSidebarOpen } = useApp();
	return (
		<div className="h-full overflow-y-auto">
			<div className="mx-auto flex max-w-[960px] flex-col gap-8 px-5 py-8 md:px-10 md:py-12">
				<header className="flex items-start gap-3">
					<Button
						variant="ghost"
						size="icon"
						aria-label="Open navigation"
						className="md:hidden"
						onClick={() => setSidebarOpen(true)}
					>
						<MenuIcon />
					</Button>
					<div className="min-w-0 flex-1">
						<h1 className="text-[24px] leading-tight font-semibold tracking-tight">
							{title}
						</h1>
						<p className="text-muted-foreground mt-1.5 text-[13.5px]">
							{description}
						</p>
					</div>
					{action}
				</header>
				{children}
			</div>
		</div>
	);
}

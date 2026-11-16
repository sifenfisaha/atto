"use client";

import { AppProvider, type AppUser, useApp } from "./app-context";
import { Sidebar } from "./sidebar";

function Shell({ children }: { children: React.ReactNode }) {
	const { sidebarOpen, setSidebarOpen, workspace } = useApp();
	return (
		<div className="bg-background flex h-svh overflow-hidden">
			<Sidebar className="max-md:hidden" />
			{sidebarOpen ? (
				<div className="fixed inset-0 z-40 md:hidden">
					<button
						type="button"
						aria-label="Close navigation"
						className="absolute inset-0 bg-black/50"
						onClick={() => setSidebarOpen(false)}
					/>
					<Sidebar className="border-border bg-background relative h-full w-64 border-r" />
				</div>
			) : null}
			<main className="flex min-w-0 flex-1 flex-col md:py-2 md:pr-2">
				{workspace?.suspended ? (
					<p
						role="alert"
						className="bg-destructive/15 text-destructive mb-2 rounded-lg px-4 py-2 text-[13px] max-md:mb-0 max-md:rounded-none"
					>
						This workspace is suspended. You can read your mail, but you cannot
						send or add anything until it is resolved. Contact support.
					</p>
				) : null}
				<div className="bg-panel md:border-border min-h-0 flex-1 overflow-hidden md:rounded-lg md:border">
					{children}
				</div>
			</main>
		</div>
	);
}

export function AppShell({
	user,
	children,
}: {
	user: AppUser;
	children: React.ReactNode;
}) {
	return (
		<AppProvider user={user}>
			<Shell>{children}</Shell>
		</AppProvider>
	);
}

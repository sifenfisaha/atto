"use client";

import { AppProvider, type AppUser, useApp } from "./app-context";
import { Sidebar } from "./sidebar";

function Shell({ children }: { children: React.ReactNode }) {
	const { sidebarOpen, setSidebarOpen } = useApp();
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
			<main className="min-w-0 flex-1 md:py-2 md:pr-2">
				<div className="bg-panel md:border-border h-full overflow-hidden md:rounded-lg md:border">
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

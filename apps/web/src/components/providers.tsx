"use client";

import { Tooltip } from "@base-ui/react/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";

import { getQueryClient } from "@/utils/orpc";

import { ThemeProvider } from "./theme-provider";

export default function Providers({ children }: { children: React.ReactNode }) {
	const queryClient = getQueryClient();

	return (
		<ThemeProvider
			attribute="class"
			defaultTheme="system"
			enableSystem
			disableTransitionOnChange
		>
			<QueryClientProvider client={queryClient}>
				<Tooltip.Provider delay={400} closeDelay={0}>
					{children}
				</Tooltip.Provider>
			</QueryClientProvider>
			<Toaster
				position="bottom-right"
				toastOptions={{
					style: {
						background: "var(--popover)",
						color: "var(--popover-foreground)",
						border: "1px solid var(--border)",
						fontSize: "13px",
						boxShadow: "var(--shadow-pop)",
					},
				}}
			/>
		</ThemeProvider>
	);
}

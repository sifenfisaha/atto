import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";

import "../index.css";
import Providers from "@/components/providers";
import PwaRegistration from "@/components/pwa-registration";

const inter = Inter({
	variable: "--font-inter",
	subsets: ["latin"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	title: { default: "Mail", template: "%s · Mail" },
	description: "Private, self-hosted mail for your own domain.",
};

export const viewport: Viewport = {
	themeColor: [
		{ media: "(prefers-color-scheme: dark)", color: "#08090a" },
		{ media: "(prefers-color-scheme: light)", color: "#fbfbfb" },
	],
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<body className={`${inter.variable} ${geistMono.variable} antialiased`}>
				<PwaRegistration />
				<Providers>{children}</Providers>
			</body>
		</html>
	);
}

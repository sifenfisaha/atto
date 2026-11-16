import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import { connection } from "next/server";

import "../index.css";
import { PRODUCT } from "@/components/brand";
import Providers from "@/components/providers";
import PwaRegistration from "@/components/pwa-registration";

import { mailConfig } from "../services";

const inter = Inter({
	variable: "--font-inter",
	subsets: ["latin"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

const DESCRIPTION = "Sign in to your mail.";

/**
 * Metadata for the app. It is kept out of search results: the marketing site
 * is the page meant to be found and shared, and it carries the link preview.
 */
export async function generateMetadata(): Promise<Metadata> {
	await connection();
	return {
		metadataBase: new URL(mailConfig.appUrl),
		title: { default: PRODUCT, template: `%s · ${PRODUCT}` },
		description: DESCRIPTION,
		applicationName: PRODUCT,
		robots: { index: false, follow: false },
		openGraph: {
			type: "website",
			siteName: PRODUCT,
			title: PRODUCT,
			description: DESCRIPTION,
			url: "/",
		},
	};
}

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

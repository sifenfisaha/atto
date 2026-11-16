import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";

import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { PRODUCT, SITE_URL } from "@/config";

const inter = Inter({
	variable: "--font-inter",
	subsets: ["latin"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

const TITLE = `${PRODUCT} · Email hosting for your own domain`;
const DESCRIPTION =
	"Mailboxes on a domain you already own. Paste a few DNS records, create your addresses, and work from one fast inbox. Private beta, by invitation.";

/**
 * Includes the link preview shown when the site is shared. The preview
 * picture is `opengraph-image.png` next to this file.
 */
export const metadata: Metadata = {
	metadataBase: new URL(SITE_URL),
	title: { default: TITLE, template: `%s · ${PRODUCT}` },
	description: DESCRIPTION,
	applicationName: PRODUCT,
	alternates: { canonical: "/" },
	openGraph: {
		type: "website",
		siteName: PRODUCT,
		title: TITLE,
		description: DESCRIPTION,
		url: "/",
		locale: "en_US",
	},
	twitter: {
		card: "summary_large_image",
		title: TITLE,
		description: DESCRIPTION,
	},
};

export const viewport: Viewport = {
	themeColor: [
		{ media: "(prefers-color-scheme: dark)", color: "#08090a" },
		{ media: "(prefers-color-scheme: light)", color: "#fbfbfb" },
	],
};

export default function RootLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<body className={`${inter.variable} ${geistMono.variable} antialiased`}>
				<ThemeProvider>{children}</ThemeProvider>
			</body>
		</html>
	);
}

import type { NextConfig } from "next";

/**
 * The marketing site is plain pages with no server-side work, so it is built
 * to static files (`out/`) and served directly by the web server. There is no
 * process to keep running.
 */
const nextConfig: NextConfig = {
	output: "export",
	devIndicators: false,
	images: { unoptimized: true },
};

export default nextConfig;

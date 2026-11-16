import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
	return {
		name: "Mail",
		short_name: "Mail",
		description: "Private, self-hosted mail for your own domain.",
		start_url: "/mail/inbox",
		display: "standalone",
		background_color: "#08090a",
		theme_color: "#08090a",
		icons: [
			{
				src: "/favicon/web-app-manifest-192x192.png",
				sizes: "192x192",
				type: "image/png",
			},
			{
				src: "/favicon/web-app-manifest-512x512.png",
				sizes: "512x512",
				type: "image/png",
			},
		],
	};
}

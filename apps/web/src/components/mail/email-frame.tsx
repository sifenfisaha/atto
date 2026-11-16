"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Renders an HTML email in a sandboxed frame: scripts never run, remote
 * content is blocked until the reader asks for it, and links open in a new tab.
 */
export function EmailFrame({
	html,
	allowRemote,
}: {
	html: string;
	allowRemote: boolean;
}) {
	const ref = useRef<HTMLIFrameElement>(null);
	const [height, setHeight] = useState(120);
	const [origin, setOrigin] = useState<string | null>(null);

	useEffect(() => setOrigin(window.location.origin), []);

	useEffect(() => {
		const frame = ref.current;
		if (!frame || !origin) return;
		let observer: ResizeObserver | undefined;
		const measure = () => {
			const doc = frame.contentDocument;
			if (!doc?.documentElement) return;
			setHeight(Math.ceil(doc.documentElement.scrollHeight));
		};
		const onLoad = () => {
			measure();
			const body = frame.contentDocument?.body;
			if (body) {
				observer = new ResizeObserver(measure);
				observer.observe(body);
			}
		};
		frame.addEventListener("load", onLoad);
		return () => {
			frame.removeEventListener("load", onLoad);
			observer?.disconnect();
		};
	}, [origin]);

	if (!origin) return null;

	const images = allowRemote
		? `${origin} data: https: http:`
		: `${origin} data:`;
	const document = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${images}; media-src ${images}; style-src 'unsafe-inline'; font-src data:;">
<base target="_blank">
<style>
html{color-scheme:light}
body{margin:0;padding:20px;font:14px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#1a1a1c;background:#fff;overflow-wrap:anywhere}
img{max-width:100%;height:auto}
table{max-width:100%}
a{color:#4856c9}
blockquote{margin:0 0 0 .8em;padding-left:.8em;border-left:2px solid #dcdce0;color:#5c5f66}
pre{white-space:pre-wrap}
</style></head><body>${html}</body></html>`;

	return (
		<iframe
			ref={ref}
			title="Message content"
			sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
			srcDoc={document}
			style={{ height }}
			className="border-border block w-full rounded-lg border bg-white"
		/>
	);
}

/** Whether the HTML references anything that would be fetched from the internet. */
export function hasRemoteContent(html: string) {
	return /(?:src|background)\s*=\s*["']?\s*https?:|url\(\s*["']?https?:/i.test(
		html,
	);
}

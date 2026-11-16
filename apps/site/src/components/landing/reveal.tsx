"use client";

import { useEffect, useRef, useState } from "react";

/** Fades its children up the first time they scroll into view. */
export function Reveal({
	children,
	delay = 0,
	className = "",
}: {
	children: React.ReactNode;
	delay?: number;
	className?: string;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const [shown, setShown] = useState(false);

	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					setShown(true);
					observer.disconnect();
				}
			},
			{ rootMargin: "0px 0px -8% 0px" },
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	return (
		<div
			ref={ref}
			data-shown={shown}
			className={`reveal ${className}`}
			style={{ "--delay": `${delay}ms` } as React.CSSProperties}
		>
			{children}
		</div>
	);
}

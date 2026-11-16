"use client";

import { useEffect, useRef } from "react";

const CELL = 64;
/** How much of a lit square's brightness is left after one 60fps frame. */
const DECAY = 0.93;

/**
 * The graph-paper background of the hero, drawn on a canvas so it can react:
 * squares light up under the pointer and fade behind it, lines brighten near
 * it, a click sends a ripple outwards, and now and then a square glows on its
 * own. It listens on the window, so the page content above it stays clickable.
 */
export function InteractiveGrid({ className = "" }: { className?: string }) {
	const ref = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const canvas = ref.current;
		const context = canvas?.getContext("2d");
		if (!canvas || !context) return;

		const reduced = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		/** Brightness of each lit square, keyed by "column,row". */
		const lit = new Map<string, number>();
		const ripples: { column: number; row: number; start: number }[] = [];
		let pointer: { x: number; y: number } | null = null;
		/** The square under the pointer; it stays lit while the pointer rests on it. */
		let hovered: string | null = null;
		let width = 0;
		let height = 0;
		let offsetX = 0;
		let line = "";
		let brand = "";
		let brandClear = "transparent";
		let frame = 0;
		let visible = true;
		let lastFrame = 0;

		const readColors = () => {
			const style = getComputedStyle(document.documentElement);
			line = style.getPropertyValue("--grid-line").trim() || "rgb(0 0 0 / 6%)";
			brand = style.getPropertyValue("--brand").trim() || "#5e6ad2";
			const hex = brand.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
			brandClear = hex
				? `rgba(${Number.parseInt(hex[1] as string, 16)}, ${Number.parseInt(hex[2] as string, 16)}, ${Number.parseInt(hex[3] as string, 16)}, 0)`
				: "transparent";
		};

		const resize = () => {
			const ratio = Math.min(window.devicePixelRatio || 1, 2);
			width = canvas.clientWidth;
			height = canvas.clientHeight;
			canvas.width = Math.round(width * ratio);
			canvas.height = Math.round(height * ratio);
			context.setTransform(ratio, 0, 0, ratio, 0, 0);
			// Centre the grid so it is symmetrical at any width.
			offsetX = ((width % CELL) - CELL) / 2;
			schedule();
		};

		const strokeLines = () => {
			context.beginPath();
			for (let x = offsetX; x <= width; x += CELL) {
				context.moveTo(Math.round(x) + 0.5, 0);
				context.lineTo(Math.round(x) + 0.5, height);
			}
			for (let y = 0; y <= height; y += CELL) {
				context.moveTo(0, y + 0.5);
				context.lineTo(width, y + 0.5);
			}
			context.stroke();
		};

		const draw = (now: number) => {
			frame = 0;
			// Fade by elapsed time, so it looks the same on 60Hz and 120Hz screens.
			const elapsed = lastFrame ? Math.min(now - lastFrame, 100) : 16.7;
			lastFrame = now;
			const fade = DECAY ** (elapsed / 16.7);
			context.clearRect(0, 0, width, height);

			// Ripples light the ring of squares they have reached.
			for (let index = ripples.length - 1; index >= 0; index--) {
				const ripple = ripples[index];
				if (!ripple) continue;
				const radius = ((now - ripple.start) / 1000) * 18;
				if (radius > 10) {
					ripples.splice(index, 1);
					continue;
				}
				const reach = Math.ceil(radius);
				for (let dx = -reach; dx <= reach; dx++) {
					for (let dy = -reach; dy <= reach; dy++) {
						const distance = Math.hypot(dx, dy);
						if (Math.abs(distance - radius) > 0.6) continue;
						const key = `${ripple.column + dx},${ripple.row + dy}`;
						lit.set(key, Math.max(lit.get(key) ?? 0, 0.9 * (1 - radius / 10)));
					}
				}
			}

			for (const [key, value] of lit) {
				const [column, row] = key.split(",").map(Number) as [number, number];
				context.globalAlpha = value * 0.34;
				context.fillStyle = brand;
				context.fillRect(
					offsetX + column * CELL + 1,
					row * CELL + 1,
					CELL - 1,
					CELL - 1,
				);
				const next = key === hovered ? 1 : value * fade;
				if (next < 0.02) lit.delete(key);
				else lit.set(key, next);
			}
			context.globalAlpha = 1;

			context.lineWidth = 1;
			context.strokeStyle = line;
			strokeLines();

			// Lines near the pointer are drawn again in the accent colour.
			if (pointer) {
				const glow = context.createRadialGradient(
					pointer.x,
					pointer.y,
					0,
					pointer.x,
					pointer.y,
					260,
				);
				glow.addColorStop(0, brand);
				glow.addColorStop(1, brandClear);
				context.globalAlpha = 0.55;
				context.strokeStyle = glow;
				strokeLines();
				context.globalAlpha = 1;
			}

			// Keep drawing only while something is still fading; otherwise rest.
			const fading = [...lit.keys()].some((key) => key !== hovered);
			if (visible && (fading || ripples.length > 0)) schedule();
			else lastFrame = 0;
		};

		const schedule = () => {
			if (!frame) frame = requestAnimationFrame(draw);
		};

		/** Pointer position inside the canvas, or null when it is elsewhere. */
		const locate = (event: PointerEvent) => {
			const box = canvas.getBoundingClientRect();
			const x = event.clientX - box.left;
			const y = event.clientY - box.top;
			return x >= 0 && y >= 0 && x <= box.width && y <= box.height
				? { x, y }
				: null;
		};

		const cellAt = (point: { x: number; y: number }) => ({
			column: Math.floor((point.x - offsetX) / CELL),
			row: Math.floor(point.y / CELL),
		});

		const onMove = (event: PointerEvent) => {
			pointer = locate(event);
			if (pointer) {
				const { column, row } = cellAt(pointer);
				hovered = `${column},${row}`;
				lit.set(hovered, 1);
			} else hovered = null;
			schedule();
		};

		const onDown = (event: PointerEvent) => {
			const point = locate(event);
			if (!point || reduced) return;
			ripples.push({ ...cellAt(point), start: performance.now() });
			schedule();
		};

		const onLeave = () => {
			pointer = null;
			hovered = null;
			schedule();
		};

		// A square glows by itself every so often, so the grid feels alive even
		// when nothing is pointing at it (and on touch screens).
		const ambient = reduced
			? 0
			: window.setInterval(() => {
					if (!visible || document.hidden) return;
					const column = Math.floor(Math.random() * Math.ceil(width / CELL));
					const row = Math.floor(
						Math.random() * Math.ceil((height * 0.6) / CELL),
					);
					const key = `${column},${row}`;
					lit.set(key, Math.max(lit.get(key) ?? 0, 0.45));
					schedule();
				}, 900);

		readColors();
		resize();

		// Colours change with the theme, which toggles a class on <html>.
		const themeWatcher = new MutationObserver(() => {
			readColors();
			schedule();
		});
		themeWatcher.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["class"],
		});

		// Stop drawing while the hero is scrolled out of view.
		const viewWatcher = new IntersectionObserver(([entry]) => {
			visible = Boolean(entry?.isIntersecting);
			if (visible) schedule();
		});
		viewWatcher.observe(canvas);

		const sizeWatcher = new ResizeObserver(resize);
		sizeWatcher.observe(canvas);

		window.addEventListener("pointermove", onMove, { passive: true });
		window.addEventListener("pointerdown", onDown, { passive: true });
		document.documentElement.addEventListener("pointerleave", onLeave);

		return () => {
			cancelAnimationFrame(frame);
			window.clearInterval(ambient);
			themeWatcher.disconnect();
			viewWatcher.disconnect();
			sizeWatcher.disconnect();
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerdown", onDown);
			document.documentElement.removeEventListener("pointerleave", onLeave);
		};
	}, []);

	return (
		<canvas
			ref={ref}
			aria-hidden
			className={`grid-fade pointer-events-none ${className}`}
		/>
	);
}

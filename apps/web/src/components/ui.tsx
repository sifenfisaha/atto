"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Tooltip } from "@base-ui/react/tooltip";
import { cn } from "@mail/ui/lib/utils";
import { Loader2, X } from "lucide-react";
import type * as React from "react";
import { useEffect, useState } from "react";

/* ----------------------------------------------------------------- Button */

const buttonVariants = {
	primary: "bg-primary text-primary-foreground hover:opacity-90",
	secondary: "border border-border bg-hover text-foreground hover:bg-active",
	ghost: "text-muted-foreground hover:bg-hover hover:text-foreground",
	danger: "bg-destructive/15 text-destructive hover:bg-destructive/25",
} as const;

const buttonSizes = {
	sm: "h-7 gap-1.5 px-2 text-[12px] max-md:h-9 max-md:px-3 max-md:text-[13px]",
	md: "h-8 gap-2 px-3 text-[13px] max-md:h-10 max-md:px-3.5 max-md:text-[14px]",
	icon: "size-7 max-md:size-10 max-md:[&_svg]:size-[18px]",
} as const;

type ButtonProps = React.ComponentProps<"button"> & {
	variant?: keyof typeof buttonVariants;
	size?: keyof typeof buttonSizes;
	loading?: boolean;
};

export function Button({
	variant = "secondary",
	size = "md",
	loading,
	className,
	children,
	disabled,
	type = "button",
	...props
}: ButtonProps) {
	return (
		<button
			type={type}
			disabled={disabled || loading}
			className={cn(
				"focus-ring inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap transition-colors duration-100 select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0",
				buttonVariants[variant],
				buttonSizes[size],
				className,
			)}
			{...props}
		>
			{loading ? <Loader2 className="animate-spin" /> : null}
			{children}
		</button>
	);
}

/* ------------------------------------------------------------------ Input */

export function Input({ className, ...props }: React.ComponentProps<"input">) {
	return (
		<input
			className={cn(
				"border-input text-foreground placeholder:text-subtle focus:border-ring h-8 w-full min-w-0 rounded-md border bg-transparent px-2.5 text-[13px] transition-colors outline-none disabled:opacity-50 max-md:h-10 max-md:px-3 max-sm:text-[16px]",
				className,
			)}
			{...props}
		/>
	);
}

export function Field({
	label,
	hint,
	error,
	children,
}: {
	label: string;
	hint?: string;
	error?: string | null;
	children: React.ReactNode;
}) {
	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: the control is passed as children
		<label className="flex flex-col gap-1.5">
			<span className="text-muted-foreground text-[12px] font-medium">
				{label}
			</span>
			{children}
			{error ? (
				<span className="text-destructive text-[12px]">{error}</span>
			) : hint ? (
				<span className="text-subtle text-[12px]">{hint}</span>
			) : null}
		</label>
	);
}

/* -------------------------------------------------------------------- Kbd */

export function Kbd({
	children,
	className,
}: {
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<kbd
			className={cn(
				"border-border bg-hover text-muted-foreground inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border px-1 font-sans text-[10.5px] font-medium",
				className,
			)}
		>
			{children}
		</kbd>
	);
}

/** The platform's command modifier, for shortcut hints: ⌘ on Apple devices, Ctrl elsewhere. */
export function useModKey() {
	const [mod, setMod] = useState("Ctrl");
	useEffect(() => {
		if (/Mac|iPhone|iPad/i.test(navigator.platform)) setMod("⌘");
	}, []);
	return mod;
}

/* ------------------------------------------------------------------ Badge */

const badgeTones = {
	neutral: "bg-hover text-muted-foreground",
	success: "bg-success/15 text-success",
	warning: "bg-warning/15 text-warning",
	danger: "bg-destructive/15 text-destructive",
	brand: "bg-brand/15 text-brand",
} as const;

export function Badge({
	tone = "neutral",
	dot,
	children,
	className,
}: {
	tone?: keyof typeof badgeTones;
	dot?: boolean;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"inline-flex h-5 items-center gap-1.5 rounded px-1.5 text-[11.5px] font-medium whitespace-nowrap",
				badgeTones[tone],
				className,
			)}
		>
			{dot ? <span className="size-1.5 rounded-full bg-current" /> : null}
			{children}
		</span>
	);
}

/* ---------------------------------------------------------------- Tooltip */

export function Tip({
	label,
	keys,
	side = "bottom",
	children,
}: {
	label: string;
	keys?: string;
	side?: "top" | "bottom" | "left" | "right";
	children: React.ReactElement;
}) {
	return (
		<Tooltip.Root>
			<Tooltip.Trigger render={children} />
			<Tooltip.Portal>
				<Tooltip.Positioner side={side} sideOffset={6} className="z-[70]">
					<Tooltip.Popup className="bg-popover text-popover-foreground shadow-pop flex items-center gap-2 rounded-md px-2 py-1 text-[12px] transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0">
						{label}
						{keys ? (
							<span className="flex gap-0.5">
								{keys.split(" ").map((key) => (
									<Kbd key={key}>{key}</Kbd>
								))}
							</span>
						) : null}
					</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}

/* ----------------------------------------------------------------- Dialog */

export function Modal({
	open,
	onOpenChange,
	title,
	description,
	children,
	className,
	hideClose,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description?: string;
	children: React.ReactNode;
	className?: string;
	hideClose?: boolean;
}) {
	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
				<Dialog.Popup
					className={cn(
						"bg-popover text-popover-foreground shadow-pop fixed top-[14vh] left-1/2 z-50 flex max-h-[76vh] w-[calc(100vw-32px)] max-w-md -translate-x-1/2 flex-col rounded-xl transition-all duration-150 outline-none data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0",
						className,
					)}
				>
					<div className="flex items-start justify-between gap-4 px-5 pt-4 pb-1">
						<div className="min-w-0">
							<Dialog.Title className="text-[15px] font-semibold tracking-tight">
								{title}
							</Dialog.Title>
							{description ? (
								<Dialog.Description className="text-muted-foreground mt-1 text-[13px]">
									{description}
								</Dialog.Description>
							) : null}
						</div>
						{hideClose ? null : (
							<Dialog.Close
								aria-label="Close"
								className="focus-ring text-muted-foreground hover:bg-hover hover:text-foreground -mr-1.5 grid size-7 shrink-0 place-items-center rounded-md max-md:size-10"
							>
								<X className="size-4" />
							</Dialog.Close>
						)}
					</div>
					{children}
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

export function ModalBody({
	children,
	className,
}: {
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			className={cn("flex flex-col gap-4 overflow-y-auto px-5 py-4", className)}
		>
			{children}
		</div>
	);
}

export function ModalFooter({ children }: { children: React.ReactNode }) {
	return (
		<div className="border-border flex items-center justify-end gap-2 border-t px-5 py-3">
			{children}
		</div>
	);
}

/* ------------------------------------------------------------------- Menu */

export const Menu = MenuPrimitive.Root;
export const MenuTrigger = MenuPrimitive.Trigger;

export function MenuContent({
	children,
	align = "start",
	side = "bottom",
	className,
}: {
	children: React.ReactNode;
	align?: "start" | "center" | "end";
	side?: "top" | "bottom" | "left" | "right";
	className?: string;
}) {
	return (
		<MenuPrimitive.Portal>
			<MenuPrimitive.Positioner
				align={align}
				side={side}
				sideOffset={6}
				className="z-[60] outline-none"
			>
				<MenuPrimitive.Popup
					className={cn(
						"bg-popover text-popover-foreground shadow-pop min-w-48 origin-(--transform-origin) rounded-lg p-1 transition-[opacity,transform] duration-100 outline-none data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-starting-style:scale-[0.97] data-starting-style:opacity-0",
						className,
					)}
				>
					{children}
				</MenuPrimitive.Popup>
			</MenuPrimitive.Positioner>
		</MenuPrimitive.Portal>
	);
}

export function MenuItem({
	children,
	onClick,
	danger,
	disabled,
	keys,
}: {
	children: React.ReactNode;
	onClick?: () => void;
	danger?: boolean;
	disabled?: boolean;
	keys?: string;
}) {
	return (
		<MenuPrimitive.Item
			onClick={onClick}
			disabled={disabled}
			className={cn(
				"data-highlighted:bg-hover [&_svg]:text-muted-foreground flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 text-[13px] outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 max-md:h-11 max-md:px-3 max-md:text-[14px] [&_svg]:size-3.5 [&_svg]:shrink-0",
				danger && "text-destructive [&_svg]:text-destructive",
			)}
		>
			{children}
			{keys ? <Kbd className="ml-auto">{keys}</Kbd> : null}
		</MenuPrimitive.Item>
	);
}

export function MenuSeparator() {
	return <MenuPrimitive.Separator className="bg-border -mx-1 my-1 h-px" />;
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
	return (
		<div className="text-subtle px-2 pt-1.5 pb-1 text-[11.5px] font-medium">
			{children}
		</div>
	);
}

/* ------------------------------------------------------------------ Misc. */

export function Spinner({ className }: { className?: string }) {
	return (
		<Loader2
			className={cn("text-muted-foreground size-4 animate-spin", className)}
		/>
	);
}

export function EmptyState({
	icon,
	title,
	description,
	action,
}: {
	icon?: React.ReactNode;
	title: string;
	description?: string;
	action?: React.ReactNode;
}) {
	return (
		<div className="flex h-full min-h-60 flex-col items-center justify-center gap-3 px-6 text-center">
			{icon ? (
				<div className="border-border bg-hover text-muted-foreground grid size-10 place-items-center rounded-lg border [&_svg]:size-[18px]">
					{icon}
				</div>
			) : null}
			<div className="max-w-xs">
				<p className="text-[14px] font-medium">{title}</p>
				{description ? (
					<p className="text-muted-foreground mt-1 text-[13px]">
						{description}
					</p>
				) : null}
			</div>
			{action}
		</div>
	);
}

const AVATAR_HUES = [250, 200, 160, 130, 40, 20, 340, 290];

export function Avatar({
	name,
	seed,
	src,
	size = 24,
	className,
}: {
	name: string;
	seed?: string;
	/** Picture to show; falls back to initials when missing or broken. */
	src?: string | null;
	size?: number;
	className?: string;
}) {
	// Remember a picture that failed to load, so initials show in its place.
	const [failed, setFailed] = useState<string | null>(null);
	let hash = 0;
	for (const char of seed ?? name)
		hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	const hue = AVATAR_HUES[hash % AVATAR_HUES.length];
	const letters = name
		.replace(/[^\p{L}\p{N}@. ]/gu, "")
		.split(/[\s.@]+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase())
		.join("");
	if (src && failed !== src) {
		return (
			// biome-ignore lint/performance/noImgElement: small pictures served from object storage, already sized
			<img
				src={src}
				alt=""
				width={size}
				height={size}
				decoding="async"
				onError={() => setFailed(src)}
				className={cn(
					"bg-hover shrink-0 rounded-full object-cover select-none",
					className,
				)}
				style={{ width: size, height: size }}
			/>
		);
	}
	return (
		<span
			aria-hidden
			className={cn(
				"grid shrink-0 place-items-center rounded-full font-semibold select-none",
				className,
			)}
			style={{
				width: size,
				height: size,
				fontSize: Math.max(9, Math.round(size * 0.4)),
				background: `oklch(0.62 0.11 ${hue} / 0.22)`,
				// Darker letters on light backgrounds, lighter on dark, so both stay readable.
				color: `light-dark(oklch(0.46 0.13 ${hue}), oklch(0.78 0.1 ${hue}))`,
			}}
		>
			{letters || "?"}
		</span>
	);
}

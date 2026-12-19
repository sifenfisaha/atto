"use client";

import { cn } from "@mail/ui/lib/utils";
import { CircleAlert, Eye, EyeOff, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useState } from "react";
import { useReducedMotion } from "./motion";

/*
 * Controls for the sign-up and setup forms. They are larger than the app's
 * dense ones (44px, 15px text) because these pages are read slowly, often on
 * a phone, by someone who has not used the product yet.
 */

export const controlClass =
	"border-input bg-panel text-foreground placeholder:text-subtle focus:border-ring h-11 w-full min-w-0 rounded-lg border px-3.5 text-[15px] transition-[border-color,box-shadow] outline-none focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--ring)_18%,transparent)] disabled:opacity-60 aria-invalid:border-destructive max-sm:text-[16px]";

export function TextField({
	label,
	hint,
	error,
	className,
	trailing,
	...props
}: React.ComponentProps<"input"> & {
	label: string;
	hint?: React.ReactNode;
	error?: string | null;
	/** Something inside the field's right edge, such as "@example.com". */
	trailing?: React.ReactNode;
}) {
	const id = useId();
	const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
	return (
		<div className="flex flex-col gap-2">
			<label htmlFor={id} className="text-[13px] font-medium">
				{label}
			</label>
			<div className="relative">
				<input
					id={id}
					aria-invalid={error ? true : undefined}
					aria-describedby={describedBy}
					className={cn(controlClass, className)}
					{...props}
				/>
				{trailing}
			</div>
			{error ? (
				<p id={`${id}-error`} className="text-destructive text-[13px]">
					{error}
				</p>
			) : hint ? (
				<p id={`${id}-hint`} className="text-muted-foreground text-[13px]">
					{hint}
				</p>
			) : null}
		</div>
	);
}

/** A password field with a button that shows what was typed. */
export function PasswordField(
	props: Omit<React.ComponentProps<typeof TextField>, "type" | "trailing">,
) {
	const [shown, setShown] = useState(false);
	return (
		<TextField
			{...props}
			type={shown ? "text" : "password"}
			className="pr-12"
			trailing={
				<button
					type="button"
					aria-label={shown ? "Hide password" : "Show password"}
					aria-pressed={shown}
					onClick={() => setShown(!shown)}
					className="focus-ring text-muted-foreground hover:text-foreground absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-md"
				>
					{shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
				</button>
			}
		/>
	);
}

const buttonTones = {
	primary: "bg-primary text-primary-foreground hover:opacity-88",
	secondary: "border-border bg-panel text-foreground hover:bg-hover border",
	ghost: "text-muted-foreground hover:bg-hover hover:text-foreground",
} as const;

/** How a BigButton looks, for a link that has to look like one. */
export const bigButtonClass = (
	tone: keyof typeof buttonTones = "primary",
	className?: string,
) =>
	cn(
		"focus-ring relative inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg px-4 text-[14.5px] font-medium whitespace-nowrap transition-[background-color,opacity,transform] duration-150 select-none active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
		buttonTones[tone],
		className,
	);

/** The landing page's button, at the size these forms use. */
export function BigButton({
	tone = "primary",
	loading,
	disabled,
	className,
	children,
	type = "button",
	...props
}: React.ComponentProps<"button"> & {
	tone?: keyof typeof buttonTones;
	loading?: boolean;
}) {
	return (
		<button
			type={type}
			disabled={disabled || loading}
			aria-busy={loading || undefined}
			className={bigButtonClass(tone, className)}
			{...props}
		>
			{loading ? (
				<>
					<Loader2 className="absolute animate-spin" />
					<span className="invisible flex items-center gap-2">{children}</span>
				</>
			) : (
				children
			)}
		</button>
	);
}

/** An error under a form that explains what to do next. */
export function FormError({
	title = "That didn't go through",
	children,
}: {
	title?: string;
	children: React.ReactNode | null;
}) {
	const reduce = useReducedMotion();
	return (
		<AnimatePresence initial={false}>
			{children ? (
				<motion.div
					key="error"
					role="alert"
					initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0 }}
					className="border-destructive/25 bg-destructive/[0.06] flex gap-3 rounded-lg border px-3.5 py-3 text-[13.5px]"
				>
					<CircleAlert className="text-destructive mt-0.5 size-4 shrink-0" />
					<div>
						<p className="font-medium">{title}</p>
						<p className="text-muted-foreground mt-0.5">{children}</p>
					</div>
				</motion.div>
			) : null}
		</AnimatePresence>
	);
}

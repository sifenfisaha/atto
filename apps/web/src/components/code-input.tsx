"use client";

import { cn } from "@mail/ui/lib/utils";
import { motion } from "motion/react";
import { useState } from "react";
import { useReducedMotion } from "./motion";

export const CODE_LENGTH = 6;

/**
 * A six-digit code field. It is one real input laid over six drawn boxes, so
 * the browser's own paste, delete, undo and SMS or password-manager autofill
 * keep working. Anything that is not a digit is dropped, so pasting "Your code
 * is 123 456" fills the field.
 */
export function CodeInput({
	value,
	onChange,
	onComplete,
	invalid,
	disabled,
	label = "Verification code",
	autoFocus,
	ref,
}: {
	value: string;
	onChange: (value: string) => void;
	onComplete: (code: string) => void;
	invalid?: boolean;
	disabled?: boolean;
	label?: string;
	autoFocus?: boolean;
	ref?: React.Ref<HTMLInputElement>;
}) {
	const reduce = useReducedMotion();
	const [focused, setFocused] = useState(false);
	const active = Math.min(value.length, CODE_LENGTH - 1);

	const set = (raw: string) => {
		const digits = raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
		onChange(digits);
		if (digits.length === CODE_LENGTH) onComplete(digits);
	};

	return (
		<div className="relative">
			<input
				ref={ref}
				aria-label={label}
				aria-invalid={invalid || undefined}
				autoComplete="one-time-code"
				inputMode="numeric"
				pattern="[0-9]*"
				maxLength={CODE_LENGTH}
				spellCheck={false}
				autoFocus={autoFocus}
				disabled={disabled}
				value={value}
				onChange={(event) => set(event.target.value)}
				onPaste={(event) => {
					event.preventDefault();
					set(event.clipboardData.getData("text"));
				}}
				// The caret always sits after the last digit, like the drawn one.
				onSelect={(event) => {
					const input = event.currentTarget;
					const end = input.value.length;
					if (input.selectionStart !== end || input.selectionEnd !== end)
						input.setSelectionRange(end, end);
				}}
				onFocus={() => setFocused(true)}
				onBlur={() => setFocused(false)}
				className="absolute inset-0 z-10 w-full cursor-text bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent disabled:cursor-default"
			/>
			<div
				aria-hidden
				className={cn("flex items-center gap-2", invalid && !reduce && "shake")}
			>
				{Array.from({ length: CODE_LENGTH }, (_, index) => {
					const digit = value[index];
					const current = focused && index === active;
					return (
						// biome-ignore lint/suspicious/noArrayIndexKey: the boxes are positions, not items
						<div key={index} className="contents">
							{index === CODE_LENGTH / 2 ? (
								<span className="bg-border h-0.5 w-3 shrink-0 rounded-full" />
							) : null}
							<div
								className={cn(
									"bg-panel relative grid h-14 min-w-0 flex-1 place-items-center rounded-lg border text-[24px] font-medium tabular-nums transition-[border-color,box-shadow] duration-150",
									invalid
										? "border-destructive"
										: current
											? "border-ring shadow-[0_0_0_3px_color-mix(in_oklab,var(--ring)_18%,transparent)]"
											: "border-input",
									disabled && "opacity-60",
								)}
							>
								{digit ? (
									<motion.span
										key={digit + index}
										initial={reduce ? false : { scale: 0.6, opacity: 0 }}
										animate={{ scale: 1, opacity: 1 }}
										transition={{ type: "spring", stiffness: 600, damping: 30 }}
									>
										{digit}
									</motion.span>
								) : current ? (
									<span className="bg-foreground h-6 w-px animate-[caret-blink_1.1s_steps(1)_infinite]" />
								) : null}
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
}

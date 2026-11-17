"use client";

import { Check, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { APP_URL } from "@/config";

const field =
	"border-input text-foreground placeholder:text-subtle focus:border-ring h-10 w-full min-w-0 rounded-md border bg-transparent px-3 text-[13px] transition-colors outline-none max-sm:text-[16px]";

/**
 * Sends an access request to the mail app, which keeps the waitlist. The
 * site itself is static and stores nothing.
 */
async function requestAccess(input: {
	email: string;
	name?: string;
	domain?: string;
	website?: string;
}) {
	const response = await fetch(`${APP_URL}/api/rpc/access/request`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ json: input }),
	});
	if (response.ok) return;
	const body = (await response.json().catch(() => null)) as {
		json?: { message?: string };
	} | null;
	const message = body?.json?.message;
	if (response.status === 429)
		throw new Error(
			"Too many requests from this network. Try again in an hour.",
		);
	throw new Error(
		!message || message === "Input validation failed"
			? "That email address does not look right. Check it and try again."
			: message,
	);
}

export function AccessForm() {
	const [email, setEmail] = useState("");
	const [name, setName] = useState("");
	const [domain, setDomain] = useState("");
	const [website, setWebsite] = useState("");
	const [state, setState] = useState<"idle" | "sending" | "done">("idle");
	const [error, setError] = useState<string | null>(null);

	if (state === "done") {
		return (
			<div
				role="status"
				className="border-border bg-panel flex items-start gap-3 rounded-xl border p-5 text-left"
			>
				<span className="bg-success/15 text-success mt-0.5 grid size-6 shrink-0 place-items-center rounded-full">
					<Check className="size-3.5" strokeWidth={2.5} />
				</span>
				<div>
					<p className="text-[14px] font-medium">You're on the list.</p>
					<p className="text-muted-foreground mt-1 text-[13px]">
						We will email {email} when your invite is ready.
					</p>
				</div>
			</div>
		);
	}

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		setError(null);
		setState("sending");
		try {
			await requestAccess({
				email,
				name: name || undefined,
				domain: domain || undefined,
				website: website || undefined,
			});
			setState("done");
		} catch (failure) {
			setState("idle");
			// A network failure has no useful message of its own.
			setError(
				failure instanceof TypeError
					? "Could not reach the server. Check your connection and try again."
					: (failure as Error).message,
			);
		}
	};

	return (
		<form
			onSubmit={submit}
			className="border-border bg-panel flex flex-col gap-3 rounded-xl border p-4 text-left sm:p-5"
		>
			<div className="grid gap-3 sm:grid-cols-2">
				<label htmlFor="access-email" className="flex flex-col gap-1.5">
					<span className="text-muted-foreground text-[12px] font-medium">
						Work email
					</span>
					<input
						id="access-email"
						required
						type="email"
						autoComplete="email"
						value={email}
						onChange={(event) => setEmail(event.target.value)}
						placeholder="you@company.com"
						className={field}
					/>
				</label>
				<label htmlFor="access-name" className="flex flex-col gap-1.5">
					<span className="text-muted-foreground text-[12px] font-medium">
						Name
					</span>
					<input
						id="access-name"
						autoComplete="name"
						value={name}
						onChange={(event) => setName(event.target.value)}
						placeholder="Optional"
						className={field}
					/>
				</label>
			</div>
			<label htmlFor="access-domain" className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-[12px] font-medium">
					Domain you want email on
				</span>
				<input
					id="access-domain"
					value={domain}
					onChange={(event) => setDomain(event.target.value)}
					placeholder="company.com (optional)"
					className={field}
				/>
			</label>
			{/* Left empty by people; filled in by form-filling bots. */}
			<input
				tabIndex={-1}
				aria-hidden
				autoComplete="off"
				name="website"
				value={website}
				onChange={(event) => setWebsite(event.target.value)}
				className="absolute -left-[9999px] size-px opacity-0"
			/>
			{error ? (
				<p role="alert" className="text-destructive text-[13px]">
					{error}
				</p>
			) : null}
			<button
				type="submit"
				disabled={state === "sending"}
				className="focus-ring bg-primary text-primary-foreground mt-1 inline-flex h-10 items-center justify-center gap-2 rounded-md text-[14px] font-medium transition-opacity hover:opacity-85 disabled:opacity-60"
			>
				{state === "sending" ? (
					<Loader2 className="size-4 animate-spin" />
				) : null}
				Request access
			</button>
			<p className="text-subtle text-center text-[12px]">
				We only use this to send your invite. See the{" "}
				<Link
					href="/privacy"
					className="hover:text-foreground underline underline-offset-2"
				>
					privacy policy
				</Link>
				.
			</p>
		</form>
	);
}

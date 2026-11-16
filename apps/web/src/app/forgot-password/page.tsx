"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { AuthShell } from "@/components/auth-shell";
import { Button, Field, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
	const [email, setEmail] = useState("");
	const [pending, setPending] = useState(false);
	const [sent, setSent] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		setError(null);
		setPending(true);
		const result = await authClient.requestPasswordReset({
			email,
			redirectTo: "/reset-password",
		});
		setPending(false);
		// Too many attempts is the only failure worth showing. Whether the
		// address has an account is never revealed.
		if (result.error?.status === 429) {
			setError("Too many attempts. Wait a few minutes and try again.");
			return;
		}
		setSent(true);
	};

	const back = (
		<Link href="/login" className="text-foreground hover:underline">
			Back to sign in
		</Link>
	);

	if (sent) {
		return (
			<AuthShell
				title="Check your email"
				subtitle={`If ${email} has an account, a reset link is on its way.`}
				footer={back}
			>
				<div className="border-border bg-panel flex items-start gap-3 rounded-lg border p-4 text-[13px]">
					<span className="bg-success/15 text-success mt-0.5 grid size-5 shrink-0 place-items-center rounded-full">
						<Check className="size-3" strokeWidth={2.5} />
					</span>
					<p className="text-muted-foreground">
						The link works for one hour. If nothing arrives, look in your spam
						folder or try again.
					</p>
				</div>
			</AuthShell>
		);
	}

	return (
		<AuthShell
			title="Reset your password"
			subtitle="We will email you a link to choose a new one."
			footer={back}
		>
			<form onSubmit={submit} className="flex flex-col gap-4">
				<Field label="Email" error={error}>
					<Input
						required
						autoFocus
						type="email"
						autoComplete="email"
						value={email}
						onChange={(event) => setEmail(event.target.value)}
						className="h-9"
					/>
				</Field>
				<Button
					type="submit"
					variant="primary"
					loading={pending}
					className="mt-1 h-9"
				>
					Send reset link
				</Button>
			</form>
		</AuthShell>
	);
}

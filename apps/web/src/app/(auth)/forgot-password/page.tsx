"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { AuthShell } from "@/components/auth-shell";
import { InboxStage } from "@/components/auth-stages";
import { BigButton, FormError, TextField } from "@/components/form";
import { authClient } from "@/lib/auth-client";

const stage = (
	<InboxStage
		title="Locked out?"
		accent="It happens."
		body="A reset link brings you back. Your mail stays exactly where it is."
	/>
);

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
		<Link
			href="/login"
			className="text-foreground focus-ring rounded font-medium hover:underline"
		>
			Back to sign in
		</Link>
	);

	if (sent) {
		return (
			<AuthShell
				stage={stage}
				title="Check your email"
				subtitle={
					<>
						If <span className="text-foreground font-medium">{email}</span> has
						an account, a reset link is on its way.
					</>
				}
				footer={back}
			>
				<div className="border-border bg-panel flex items-start gap-3 rounded-xl border p-4 text-[13.5px]">
					<span className="bg-success/15 text-success grid size-8 shrink-0 place-items-center rounded-lg">
						<MailCheck className="size-4" />
					</span>
					<p className="text-muted-foreground leading-relaxed">
						The link works for one hour. If nothing arrives in a few minutes,
						look in your spam folder or{" "}
						<button
							type="button"
							onClick={() => setSent(false)}
							className="focus-ring text-foreground rounded font-medium hover:underline"
						>
							try again
						</button>
						.
					</p>
				</div>
			</AuthShell>
		);
	}

	return (
		<AuthShell
			stage={stage}
			title="Reset your password"
			subtitle="We'll email you a link to choose a new one."
			footer={back}
		>
			<form onSubmit={submit} className="flex flex-col gap-5">
				<TextField
					label="Email"
					required
					autoFocus
					type="email"
					autoComplete="email"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
					placeholder="you@example.com"
				/>
				<FormError>{error}</FormError>
				<BigButton type="submit" loading={pending}>
					Send reset link
				</BigButton>
			</form>
		</AuthShell>
	);
}

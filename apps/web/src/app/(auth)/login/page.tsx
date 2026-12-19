"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { AuthShell, SplitShell } from "@/components/auth-shell";
import { InboxStage, PathStage } from "@/components/auth-stages";
import {
	BigButton,
	FormError,
	PasswordField,
	TextField,
} from "@/components/form";
import { VerifyEmail } from "@/components/verify-email";
import { authClient } from "@/lib/auth-client";
import { usePendingEmail } from "@/lib/pending-email";

export default function LoginPage() {
	const router = useRouter();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);
	// An unconfirmed account's address, waiting for its code. It survives a
	// refresh; the first code goes out only when sign-in finds it unconfirmed.
	const awaiting = usePendingEmail("sign-in");
	const [sendOnOpen, setSendOnOpen] = useState(false);
	const emailInput = useRef<HTMLInputElement>(null);

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		setError(null);
		setPending(true);
		const result = await authClient.signIn.email({ email, password });
		if (result.error) {
			setPending(false);
			// The account exists but its address was never confirmed: finish that now.
			if (result.error.code === "EMAIL_NOT_VERIFIED") {
				setSendOnOpen(true);
				awaiting.set(email.trim());
				return;
			}
			setError(
				result.error.status === 429
					? "Too many attempts. Wait a minute and try again."
					: result.error.status === 401
						? "That email and password don't match an account."
						: (result.error.message ?? "Something went wrong. Try again."),
			);
			return;
		}
		router.push("/mail/inbox");
		router.refresh();
	};

	if (awaiting.email) {
		const address = awaiting.email;
		return (
			<SplitShell stage={<PathStage stage="code" />}>
				<div className="rise">
					<VerifyEmail
						email={address}
						password={password || null}
						sendOnOpen={sendOnOpen}
						onVerified={() => {
							awaiting.forget();
							router.push("/mail/inbox");
							router.refresh();
						}}
						onChangeEmail={() => {
							setEmail(address);
							awaiting.set(null);
							requestAnimationFrame(() => emailInput.current?.select());
						}}
						onRestart={() => {
							awaiting.forget();
							router.push(`/signup?email=${encodeURIComponent(address)}`);
						}}
					/>
				</div>
			</SplitShell>
		);
	}

	return (
		<AuthShell
			stage={<InboxStage />}
			title="Sign in"
			subtitle="Welcome back. Pick up where you left off."
			footer={
				<>
					New here?{" "}
					<Link
						href="/signup"
						className="text-foreground focus-ring rounded font-medium hover:underline"
					>
						Create an account
					</Link>
				</>
			}
		>
			<form onSubmit={submit} className="flex flex-col gap-5">
				<TextField
					ref={emailInput}
					label="Email"
					required
					autoFocus
					type="email"
					autoComplete="email"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
					placeholder="you@example.com"
				/>
				<div className="flex flex-col gap-2">
					<PasswordField
						label="Password"
						required
						autoComplete="current-password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
					/>
					<Link
						href="/forgot-password"
						className="text-muted-foreground hover:text-foreground focus-ring self-start rounded py-1 text-[13px]"
					>
						Forgot your password?
					</Link>
				</div>
				<FormError title="Couldn't sign in">{error}</FormError>
				<BigButton type="submit" loading={pending}>
					Sign in
				</BigButton>
			</form>
		</AuthShell>
	);
}

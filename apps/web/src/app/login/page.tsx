"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AuthShell } from "@/components/auth-shell";
import { PRODUCT, SITE_URL } from "@/components/brand";
import { Button, Field, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

export default function LoginPage() {
	const router = useRouter();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		setError(null);
		setPending(true);
		const result = await authClient.signIn.email({ email, password });
		setPending(false);
		if (result.error) {
			setError(
				result.error.status === 429
					? "Too many attempts. Wait a minute and try again."
					: (result.error.message ?? "Something went wrong. Try again."),
			);
			return;
		}
		router.push("/mail/inbox");
		router.refresh();
	};

	return (
		<AuthShell
			title={`Sign in to ${PRODUCT}`}
			subtitle="Welcome back."
			footer={
				<>
					No account yet?{" "}
					<a
						href={`${SITE_URL}/#access`}
						className="text-foreground hover:underline"
					>
						Request access
					</a>
				</>
			}
		>
			<form onSubmit={submit} className="flex flex-col gap-4">
				<Field label="Email">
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
				<Field label="Password" error={error}>
					<Input
						required
						type="password"
						autoComplete="current-password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						className="h-9"
					/>
				</Field>
				<Button
					type="submit"
					variant="primary"
					loading={pending}
					className="mt-1 h-9"
				>
					Sign in
				</Button>
				<Link
					href="/forgot-password"
					className="text-muted-foreground hover:text-foreground focus-ring -mt-1 self-center rounded px-2 py-2 text-[13px]"
				>
					Forgot your password?
				</Link>
			</form>
		</AuthShell>
	);
}

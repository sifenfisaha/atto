"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import { AuthShell } from "@/components/auth-shell";
import { Button, Field, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

function ResetPassword() {
	const router = useRouter();
	const params = useSearchParams();
	const token = params.get("token");
	const [password, setPassword] = useState("");
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);

	if (!token || params.get("error")) {
		return (
			<AuthShell
				title="This link has expired"
				subtitle="Reset links work once, for one hour. Ask for a new one to continue."
			>
				<Link href="/forgot-password">
					<Button variant="primary" className="h-9 w-full">
						Send a new link
					</Button>
				</Link>
			</AuthShell>
		);
	}

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		setError(null);
		setPending(true);
		const result = await authClient.resetPassword({
			newPassword: password,
			token,
		});
		setPending(false);
		if (result.error) {
			setError(
				result.error.status === 429
					? "Too many attempts. Wait a minute and try again."
					: (result.error.message ??
							"This link is no longer valid. Ask for a new one."),
			);
			return;
		}
		toast.success("Password changed. Sign in with the new one.");
		router.push("/login");
	};

	return (
		<AuthShell
			title="Choose a new password"
			subtitle="You will be signed out everywhere else."
		>
			<form onSubmit={submit} className="flex flex-col gap-4">
				<Field
					label="New password"
					hint="At least 10 characters."
					error={error}
				>
					<Input
						required
						autoFocus
						type="password"
						minLength={10}
						autoComplete="new-password"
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
					Change password
				</Button>
			</form>
		</AuthShell>
	);
}

export default function ResetPasswordPage() {
	return (
		<Suspense>
			<ResetPassword />
		</Suspense>
	);
}

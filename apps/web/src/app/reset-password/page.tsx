"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import { AuthShell } from "@/components/auth-shell";
import { InboxStage } from "@/components/auth-stages";
import { BigButton, FormError, PasswordField } from "@/components/form";
import { authClient } from "@/lib/auth-client";

const MIN_PASSWORD = 10;

const stage = (
	<InboxStage
		title="A fresh password."
		accent="Same inbox."
		body="Choosing a new password signs out every other device."
	/>
);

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
				stage={stage}
				title="This link has expired"
				subtitle="Reset links work once, for one hour. Ask for a new one to continue."
			>
				<Link
					href="/forgot-password"
					className="focus-ring bg-primary text-primary-foreground inline-flex h-11 w-full items-center justify-center rounded-lg text-[14.5px] font-medium hover:opacity-88"
				>
					Send a new link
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
			stage={stage}
			title="Choose a new password"
			subtitle="You will be signed out everywhere else."
		>
			<form onSubmit={submit} className="flex flex-col gap-5">
				<PasswordField
					label="New password"
					required
					autoFocus
					minLength={MIN_PASSWORD}
					autoComplete="new-password"
					value={password}
					onChange={(event) => setPassword(event.target.value)}
					hint={`At least ${MIN_PASSWORD} characters.`}
				/>
				<FormError>{error}</FormError>
				<BigButton type="submit" loading={pending}>
					Change password
				</BigButton>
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

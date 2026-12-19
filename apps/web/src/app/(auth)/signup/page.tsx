"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { AuthShell, SplitShell } from "@/components/auth-shell";
import { PathStage } from "@/components/auth-stages";
import { SITE_URL } from "@/components/brand";
import {
	BigButton,
	FormError,
	PasswordField,
	TextField,
} from "@/components/form";
import { VerifyEmail } from "@/components/verify-email";
import { authClient } from "@/lib/auth-client";
import { orpc } from "@/utils/orpc";

const MIN_PASSWORD = 10;
/** The email of a sign-up waiting for its code, for this tab. */
const PENDING_KEY = "atto-pending-sign-up";

function SignUp() {
	const router = useRouter();
	const params = useSearchParams();
	const token = params.get("invite") ?? "";
	// An invite only fills in the address it was sent to.
	const invite = useQuery(
		orpc.access.invite.queryOptions({
			input: { token },
			enabled: Boolean(token),
			retry: false,
		}),
	);
	const invitedEmail = invite.data?.valid ? invite.data.email : null;

	const [stage, setStage] = useState<"account" | "code">("account");
	const [name, setName] = useState("");
	const [typedEmail, setTypedEmail] = useState<string | null>(null);
	const [password, setPassword] = useState("");
	const [error, setError] = useState<React.ReactNode>(null);
	const [pending, setPending] = useState(false);
	const emailInput = useRef<HTMLInputElement>(null);
	const passwordInput = useRef<HTMLInputElement>(null);
	const email = typedEmail ?? invitedEmail ?? params.get("email") ?? "";

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		setError(null);
		setPending(true);
		const result = await authClient.signUp.email({
			name: name.trim(),
			email: email.trim(),
			password,
		});
		setPending(false);
		if (result.error) {
			const code = result.error.code ?? "";
			setError(
				code.startsWith("USER_ALREADY_EXISTS") ? (
					<>
						There is already an account for this address.{" "}
						<Link href="/login" className="text-foreground underline">
							Sign in
						</Link>{" "}
						instead.
					</>
				) : result.error.status === 429 ? (
					"Too many sign-ups from here. Wait a minute and try again."
				) : (
					(result.error.message ?? "Something went wrong. Try again.")
				),
			);
			return;
		}
		sessionStorage.setItem(PENDING_KEY, email.trim());
		setStage("code");
	};

	// A refresh on the code step comes back to it. The password is gone from
	// memory by then, so the code step asks for it.
	useEffect(() => {
		const pendingEmail = sessionStorage.getItem(PENDING_KEY);
		if (!pendingEmail) return;
		setTypedEmail(pendingEmail);
		setStage("code");
	}, []);

	const backToForm = (focus: "email" | "password") => {
		sessionStorage.removeItem(PENDING_KEY);
		setStage("account");
		if (focus === "password") setPassword("");
		requestAnimationFrame(() =>
			focus === "email"
				? emailInput.current?.select()
				: passwordInput.current?.focus(),
		);
	};

	if (stage === "code") {
		return (
			<SplitShell stage={<PathStage stage="code" />}>
				<div className="rise">
					<VerifyEmail
						email={email.trim()}
						password={password || null}
						sendOnOpen={false}
						onVerified={() => {
							sessionStorage.removeItem(PENDING_KEY);
							router.push("/onboarding");
							router.refresh();
						}}
						onChangeEmail={() => backToForm("email")}
						onRestart={() => backToForm("password")}
					/>
				</div>
			</SplitShell>
		);
	}

	return (
		<AuthShell
			stage={<PathStage stage="account" />}
			title="Create your account"
			subtitle="Start free. Your first mailbox is about ten minutes away."
			footer={
				<>
					Already have an account?{" "}
					<Link
						href="/login"
						className="text-foreground focus-ring rounded font-medium hover:underline"
					>
						Sign in
					</Link>
				</>
			}
		>
			<form onSubmit={submit} className="flex flex-col gap-5">
				<TextField
					label="Your name"
					required
					autoFocus
					autoComplete="name"
					value={name}
					onChange={(event) => setName(event.target.value)}
					placeholder="Maya Okafor"
					hint="Shown to the people you write to. You can change it per address."
				/>
				<TextField
					ref={emailInput}
					label="Email"
					required
					type="email"
					autoComplete="email"
					value={email}
					onChange={(event) => setTypedEmail(event.target.value)}
					placeholder="you@example.com"
					hint={
						invitedEmail && email === invitedEmail
							? "The address your invite was sent to."
							: "We'll send a code here to confirm it."
					}
				/>
				<PasswordField
					ref={passwordInput}
					label="Password"
					required
					minLength={MIN_PASSWORD}
					autoComplete="new-password"
					value={password}
					onChange={(event) => setPassword(event.target.value)}
					hint={
						password.length > 0 && password.length < MIN_PASSWORD
							? `${MIN_PASSWORD - password.length} more ${MIN_PASSWORD - password.length === 1 ? "character" : "characters"}`
							: `At least ${MIN_PASSWORD} characters.`
					}
				/>
				<FormError>{error}</FormError>
				<BigButton type="submit" loading={pending} className="mt-1">
					Create account
					<ArrowRight />
				</BigButton>
				<p className="text-subtle text-[12.5px] leading-relaxed">
					By creating an account you agree to the{" "}
					<a
						href={`${SITE_URL}/terms`}
						target="_blank"
						rel="noreferrer"
						className="hover:text-foreground underline underline-offset-2"
					>
						terms of service
					</a>{" "}
					and the{" "}
					<a
						href={`${SITE_URL}/privacy`}
						target="_blank"
						rel="noreferrer"
						className="hover:text-foreground underline underline-offset-2"
					>
						privacy policy
					</a>
					.
				</p>
			</form>
		</AuthShell>
	);
}

export default function SignUpPage() {
	return (
		<Suspense>
			<SignUp />
		</Suspense>
	);
}

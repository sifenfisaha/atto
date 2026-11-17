"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { AuthShell } from "@/components/auth-shell";
import { PRODUCT, SITE_URL } from "@/components/brand";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { orpc } from "@/utils/orpc";

function SignUp() {
	const router = useRouter();
	const token = useSearchParams().get("invite") ?? "";
	const setup = useQuery(orpc.setup.status.queryOptions());
	const invite = useQuery(
		orpc.access.invite.queryOptions({
			input: { token },
			enabled: Boolean(token),
		}),
	);

	const [name, setName] = useState("");
	const [firstEmail, setFirstEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	// Before anyone has signed up, the first account sets the service up.
	const first = setup.data ? !setup.data.hasOwner : false;
	const email = first ? firstEmail : (invite.data?.email ?? "");
	const loading = setup.isPending || (Boolean(token) && invite.isPending);
	const allowed = first || invite.data?.valid;

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		setError(null);
		setPending(true);
		const result = await authClient.signUp.email(
			{ name: name.trim(), email, password },
			{ headers: { "x-invite-token": token } },
		);
		setPending(false);
		if (result.error) {
			setError(result.error.message ?? "Something went wrong. Try again.");
			return;
		}
		router.push("/domains");
		router.refresh();
	};

	if (loading) {
		return (
			<AuthShell title={`Join ${PRODUCT}`} subtitle="Checking your invite…">
				<div className="grid h-24 place-items-center">
					<Spinner />
				</div>
			</AuthShell>
		);
	}

	if (!allowed) {
		return (
			<AuthShell
				title="This invite is not valid"
				subtitle={`${PRODUCT} is invite-only for now. The link may have been used already, or copied incompletely.`}
				footer={
					<>
						Already have an account?{" "}
						<Link href="/login" className="text-foreground hover:underline">
							Sign in
						</Link>
					</>
				}
			>
				<a href={`${SITE_URL}/#access`}>
					<Button variant="primary" className="h-9 w-full">
						Request access
					</Button>
				</a>
			</AuthShell>
		);
	}

	return (
		<AuthShell
			title={first ? `Set up ${PRODUCT}` : "Create your account"}
			subtitle={
				first
					? "Create the operator account for this service."
					: "You're invited. Welcome in."
			}
			footer={
				<>
					Already have an account?{" "}
					<Link href="/login" className="text-foreground hover:underline">
						Sign in
					</Link>
				</>
			}
		>
			<form onSubmit={submit} className="flex flex-col gap-4">
				<Field label="Name">
					<Input
						required
						autoFocus
						autoComplete="name"
						value={name}
						onChange={(event) => setName(event.target.value)}
						className="h-9"
					/>
				</Field>
				<Field
					label="Email"
					hint={first ? undefined : "The address your invite was sent to."}
				>
					<Input
						required
						type="email"
						autoComplete="email"
						value={email}
						readOnly={!first}
						onChange={(event) => setFirstEmail(event.target.value)}
						className={first ? "h-9" : "text-muted-foreground h-9"}
					/>
				</Field>
				<Field label="Password" hint="At least 10 characters." error={error}>
					<Input
						required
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
					Create account
				</Button>
				<p className="text-subtle text-center text-[12px]">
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

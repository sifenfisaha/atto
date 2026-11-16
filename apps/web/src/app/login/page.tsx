"use client";

import { useQuery } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Field, Input, Spinner } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { orpc } from "@/utils/orpc";

export default function LoginPage() {
	const router = useRouter();
	const setup = useQuery(orpc.setup.status.queryOptions());
	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	// The first visitor creates the owner account; after that it is sign-in only.
	const creating = setup.data ? !setup.data.hasOwner : false;

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		setError(null);
		setPending(true);
		const result = creating
			? await authClient.signUp.email({ name: name.trim(), email, password })
			: await authClient.signIn.email({ email, password });
		setPending(false);
		if (result.error) {
			setError(result.error.message ?? "Something went wrong. Try again.");
			return;
		}
		router.push("/mail/inbox");
		router.refresh();
	};

	return (
		<main className="bg-background grid min-h-svh place-items-center px-4">
			<div className="w-full max-w-[340px]">
				<div className="mb-8 flex flex-col items-center gap-4 text-center">
					<div className="border-border bg-panel shadow-pop grid size-11 place-items-center rounded-xl border">
						<Mail className="size-5" />
					</div>
					<div>
						<h1 className="text-[20px] font-semibold tracking-tight">
							{creating ? "Set up your mail" : "Sign in to Mail"}
						</h1>
						<p className="text-muted-foreground mt-1 text-[13px]">
							{creating
								? "Create the owner account for this server."
								: "Your private mail, on your own domain."}
						</p>
					</div>
				</div>

				{setup.isPending ? (
					<div className="grid h-40 place-items-center">
						<Spinner />
					</div>
				) : (
					<form onSubmit={submit} className="flex flex-col gap-4">
						{creating ? (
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
						) : null}
						<Field
							label="Email"
							hint={
								creating
									? "Used to sign in. It can be any address you own."
									: undefined
							}
						>
							<Input
								required
								type="email"
								autoFocus={!creating}
								autoComplete="email"
								value={email}
								onChange={(event) => setEmail(event.target.value)}
								className="h-9"
							/>
						</Field>
						<Field
							label="Password"
							hint={creating ? "At least 10 characters." : undefined}
							error={error}
						>
							<Input
								required
								type="password"
								minLength={creating ? 10 : undefined}
								autoComplete={creating ? "new-password" : "current-password"}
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
							{creating ? "Create account" : "Sign in"}
						</Button>
					</form>
				)}
			</div>
		</main>
	);
}

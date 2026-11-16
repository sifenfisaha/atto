"use client";

import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";

import { Button, Input } from "@/components/ui";
import { orpc } from "@/utils/orpc";

export function AccessForm() {
	const [email, setEmail] = useState("");
	const [name, setName] = useState("");
	const [domain, setDomain] = useState("");
	const [website, setWebsite] = useState("");
	const request = useMutation(orpc.access.request.mutationOptions());

	if (request.isSuccess) {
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
						We invite people in small groups so every domain gets set up
						properly. Your invite will arrive at {email}.
					</p>
				</div>
			</div>
		);
	}

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				request.mutate({
					email,
					name: name || undefined,
					domain: domain || undefined,
					website: website || undefined,
				});
			}}
			className="border-border bg-panel flex flex-col gap-3 rounded-xl border p-4 text-left sm:p-5"
		>
			<div className="grid gap-3 sm:grid-cols-2">
				<label htmlFor="access-email" className="flex flex-col gap-1.5">
					<span className="text-muted-foreground text-[12px] font-medium">
						Work email
					</span>
					<Input
						id="access-email"
						required
						type="email"
						autoComplete="email"
						value={email}
						onChange={(event) => setEmail(event.target.value)}
						placeholder="you@company.com"
						className="h-10"
					/>
				</label>
				<label htmlFor="access-name" className="flex flex-col gap-1.5">
					<span className="text-muted-foreground text-[12px] font-medium">
						Name
					</span>
					<Input
						id="access-name"
						autoComplete="name"
						value={name}
						onChange={(event) => setName(event.target.value)}
						placeholder="Optional"
						className="h-10"
					/>
				</label>
			</div>
			<label htmlFor="access-domain" className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-[12px] font-medium">
					Domain you want email on
				</span>
				<Input
					id="access-domain"
					value={domain}
					onChange={(event) => setDomain(event.target.value)}
					placeholder="company.com (optional)"
					className="h-10"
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
			{request.isError ? (
				<p role="alert" className="text-destructive text-[13px]">
					{request.error.message === "Input validation failed"
						? "That email address does not look right. Check it and try again."
						: request.error.message}
				</p>
			) : null}
			<Button
				type="submit"
				variant="primary"
				loading={request.isPending}
				className="mt-1 h-10 text-[14px]"
			>
				Request access
			</Button>
			<p className="text-subtle text-center text-[12px]">
				No spam. We only write to send your invite.
			</p>
		</form>
	);
}

"use client";

import { ArrowUpRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { authClient } from "@/lib/auth-client";

import { FormHeading } from "./auth-shell";
import { CODE_LENGTH, CodeInput } from "./code-input";
import { BigButton, FormError } from "./form";

const RESEND_SECONDS = 30;

type Failure = { title: string; message: string; needsNewCode: boolean };

/** What went wrong with a code, in words that say what to do next. */
function failureFor(error: { code?: string; status?: number }): Failure {
	switch (error.code) {
		case "INVALID_OTP":
			return {
				title: "That code doesn't match",
				message: "Check the newest email from us and type its code again.",
				needsNewCode: false,
			};
		case "OTP_EXPIRED":
			return {
				title: "That code has expired",
				message: "Codes work for 10 minutes. Send a new one below.",
				needsNewCode: true,
			};
		case "TOO_MANY_ATTEMPTS":
			return {
				title: "Too many wrong codes",
				message: "For safety that code is now blocked. Send a new one below.",
				needsNewCode: true,
			};
	}
	if (error.status === 429)
		return {
			title: "Too many tries",
			message: "Wait a minute, then try again.",
			needsNewCode: false,
		};
	return {
		title: "That didn't go through",
		message: "Check your connection and try again.",
		needsNewCode: false,
	};
}

/** Big webmail providers, so the code is one click away. */
const WEBMAIL: { match: RegExp; name: string; url: string }[] = [
	{
		match: /@(gmail|googlemail)\.com$/i,
		name: "Gmail",
		url: "https://mail.google.com/mail/u/0/#inbox",
	},
	{
		match: /@(outlook|hotmail|live|msn)\.[a-z.]+$/i,
		name: "Outlook",
		url: "https://outlook.live.com/mail/0/inbox",
	},
	{
		match: /@(icloud|me|mac)\.com$/i,
		name: "iCloud Mail",
		url: "https://www.icloud.com/mail",
	},
	{
		match: /@yahoo\.[a-z.]+$/i,
		name: "Yahoo Mail",
		url: "https://mail.yahoo.com",
	},
	{
		match: /@(proton\.me|protonmail\.com|pm\.me)$/i,
		name: "Proton Mail",
		url: "https://mail.proton.me",
	},
];

/**
 * The step after sign-up (or a sign-in with an unconfirmed address): type or
 * paste the six-digit code from the email. A full code submits by itself.
 */
export function VerifyEmail({
	email,
	sendOnOpen,
	onVerified,
	onChangeEmail,
}: {
	email: string;
	/** Sign-up has already sent a code; sign-in has not. */
	sendOnOpen: boolean;
	onVerified: () => void | Promise<void>;
	onChangeEmail: () => void;
}) {
	const [code, setCode] = useState("");
	const [failure, setFailure] = useState<Failure | null>(null);
	const [attempt, setAttempt] = useState(0);
	const [pending, setPending] = useState(false);
	const [resendAt, setResendAt] = useState(() =>
		sendOnOpen ? 0 : Date.now() + RESEND_SECONDS * 1000,
	);
	const [now, setNow] = useState(() => Date.now());
	const [notice, setNotice] = useState("");
	const input = useRef<HTMLInputElement>(null);
	const webmail = WEBMAIL.find((provider) => provider.match.test(email));

	const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
	useEffect(() => {
		if (resendAt <= Date.now()) return;
		const timer = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(timer);
	}, [resendAt]);

	const send = async () => {
		setResendAt(Date.now() + RESEND_SECONDS * 1000);
		setNow(Date.now());
		const result = await authClient.emailOtp.sendVerificationOtp({
			email,
			type: "email-verification",
		});
		if (result.error) {
			setFailure(
				result.error.status === 429
					? {
							title: "Too many codes sent",
							message: "Wait a few minutes before asking for another.",
							needsNewCode: false,
						}
					: {
							title: "We couldn't send a code",
							message: "Try again in a moment.",
							needsNewCode: true,
						},
			);
			return false;
		}
		return true;
	};

	// Sign-in only finds out the address is unconfirmed now, so it sends the
	// first code here. A ref keeps a double effect run from sending two.
	const sentOnOpen = useRef(false);
	useEffect(() => {
		if (!sendOnOpen || sentOnOpen.current) return;
		sentOnOpen.current = true;
		void send();
	});

	const resend = async () => {
		setFailure(null);
		setCode("");
		if (await send()) {
			setNotice(`A new code is on its way to ${email}.`);
			input.current?.focus();
		}
	};

	const verify = async (otp: string) => {
		if (pending) return;
		setPending(true);
		setFailure(null);
		const result = await authClient.emailOtp.verifyEmail({ email, otp });
		if (result.error) {
			setPending(false);
			setFailure(failureFor(result.error));
			setAttempt((value) => value + 1);
			setCode("");
			input.current?.focus();
			return;
		}
		await onVerified();
	};

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (code.length === CODE_LENGTH) void verify(code);
			}}
			noValidate
		>
			<FormHeading
				title="Check your email"
				description={
					<>
						We sent a 6-digit code to{" "}
						<span className="text-foreground font-medium break-words">
							{email}
						</span>
						. It works for 10 minutes.
					</>
				}
			/>
			<div className="flex flex-col gap-4">
				<div key={attempt}>
					<CodeInput
						ref={input}
						autoFocus
						value={code}
						onChange={(value) => {
							setCode(value);
							if (value) setFailure(null);
						}}
						onComplete={(value) => void verify(value)}
						invalid={Boolean(failure) && attempt > 0 && code === ""}
						disabled={pending}
					/>
				</div>
				<FormError title={failure?.title}>{failure?.message ?? null}</FormError>
				<BigButton
					type="submit"
					loading={pending}
					disabled={code.length < CODE_LENGTH}
				>
					{pending ? "Checking" : "Verify email"}
				</BigButton>
				{webmail ? (
					<BigButton
						tone="secondary"
						onClick={() => window.open(webmail.url, "_blank", "noreferrer")}
					>
						Open {webmail.name}
						<ArrowUpRight />
					</BigButton>
				) : null}
			</div>

			<div className="text-muted-foreground mt-7 flex flex-col gap-1.5 text-[13.5px]">
				<p>
					No email?{" "}
					{wait > 0 ? (
						<span className="tabular-nums">
							You can ask for a new code in {wait}s.
						</span>
					) : (
						<button
							type="button"
							onClick={() => void resend()}
							className={`focus-ring rounded font-medium underline-offset-2 hover:underline ${failure?.needsNewCode ? "text-brand" : "text-foreground"}`}
						>
							Send a new code
						</button>
					)}
				</p>
				<p>
					Wrong address?{" "}
					<button
						type="button"
						onClick={onChangeEmail}
						className="focus-ring text-foreground rounded font-medium underline-offset-2 hover:underline"
					>
						Change email
					</button>
				</p>
				<p aria-live="polite" className="text-success min-h-5">
					{notice}
				</p>
			</div>
		</form>
	);
}

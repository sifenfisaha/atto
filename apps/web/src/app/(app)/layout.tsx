import { onboardingRequired } from "@mail/api/routers/onboarding";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/app-shell";

import { auth, db } from "../../services";

export default async function AppLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const session = await auth.api.getSession({ headers: await headers() });
	if (!session?.user) redirect("/login");
	// A new workspace finishes guided setup before it sees the app.
	if (await onboardingRequired(db, session.user.id)) redirect("/onboarding");

	return (
		<AppShell
			user={{
				name: session.user.name,
				email: session.user.email,
				image: session.user.image ?? null,
			}}
		>
			{children}
		</AppShell>
	);
}

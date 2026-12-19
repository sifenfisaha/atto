import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "../../services";

/**
 * Sign-in, sign-up and password reset are for people who are signed out.
 * Anyone signed in goes to the app, which sends an unfinished workspace on to
 * its setup.
 */
export default async function AuthLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const session = await auth.api.getSession({ headers: await headers() });
	if (session?.user) redirect("/mail/inbox");
	return children;
}

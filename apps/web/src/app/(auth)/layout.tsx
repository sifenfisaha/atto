import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "../../services";

/**
 * Sign-in, sign-up and asking for a reset link are for people who are signed
 * out. Anyone signed in goes to the app, which sends an unfinished workspace
 * on to its setup. Choosing a new password from a reset link lives outside
 * this group, so the link works whoever is signed in on the device.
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

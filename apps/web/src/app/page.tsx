import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "../services";

/**
 * The app has no page of its own at the root: signed-in people go to their
 * inbox, everyone else to sign-in. The marketing site lives on its own domain.
 */
export default async function Home() {
	const session = await auth.api.getSession({ headers: await headers() });
	redirect(session?.user ? "/mail/inbox" : "/login");
}

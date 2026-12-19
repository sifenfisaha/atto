import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { OnboardingFlow } from "@/components/onboarding/flow";

import { auth } from "../../services";

export const metadata: Metadata = { title: "Set up your domain" };

/**
 * Guided setup. A new workspace is sent here until it finishes; afterwards it
 * stays reachable as "finish setup", and picks its step from server data.
 */
export default async function OnboardingPage() {
	const session = await auth.api.getSession({ headers: await headers() });
	if (!session?.user) redirect("/login");
	return (
		<Suspense>
			<OnboardingFlow />
		</Suspense>
	);
}

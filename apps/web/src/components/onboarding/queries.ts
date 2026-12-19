"use client";

import { useQuery } from "@tanstack/react-query";

import { client } from "@/utils/orpc";

import { quiet } from "./model";

/*
 * The live checks behind the setup. Each one shares a cache entry between the
 * step that polls it and the stage preview that shows it, and each reports a
 * failure as data (see `quiet`) so a poll never toasts.
 */

const CHECK_MS = 10_000;
const VERIFY_MS = 8_000;
const INBOX_MS = 4_000;

/** Every record's live status. `poll` keeps it fresh while a step needs it. */
export function useCheck(
	domainId: string | null,
	{ enabled = true, poll = false }: { enabled?: boolean; poll?: boolean } = {},
) {
	return useQuery({
		queryKey: ["onboarding", "check", domainId],
		queryFn: () => quiet(client.domains.check({ id: domainId as string })),
		enabled: enabled && Boolean(domainId),
		staleTime: 5_000,
		refetchInterval: poll ? CHECK_MS : false,
		refetchOnWindowFocus: poll,
	});
}

/** The ownership check. It stops polling once the domain is proven. */
export function useVerify(domainId: string, enabled: boolean) {
	return useQuery({
		queryKey: ["onboarding", "verify", domainId],
		queryFn: () => quiet(client.domains.verify({ id: domainId })),
		enabled,
		refetchInterval: (query) => {
			const result = query.state.data;
			if (result?.ok && result.data.verified) return false;
			if (result && !result.ok && result.code === "CONFLICT") return false;
			return VERIFY_MS;
		},
		refetchIntervalInBackground: false,
		refetchOnWindowFocus: true,
	});
}

/** What we can tell about a domain before it is claimed. */
export function useInspect(name: string | null) {
	return useQuery({
		queryKey: ["onboarding", "inspect", name],
		queryFn: () => quiet(client.domains.inspect({ name: name as string })),
		enabled: Boolean(name),
		staleTime: 60_000,
	});
}

/** The newest message from someone else since the test began. */
export function useInbox(addressId: string | null, since: Date | null) {
	return useQuery({
		queryKey: ["onboarding", "inbox", addressId, since?.toISOString()],
		queryFn: () =>
			quiet(
				client.onboarding.inbox({
					addressId: addressId as string,
					since: since as Date,
				}),
			),
		enabled: Boolean(addressId && since),
		refetchInterval: (query) => {
			const result = query.state.data;
			return result?.ok && result.data.message ? false : INBOX_MS;
		},
	});
}

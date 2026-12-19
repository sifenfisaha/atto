"use client";

import { useQuery } from "@tanstack/react-query";

import { client } from "@/utils/orpc";

import { type DomainCheck, quiet } from "./model";

/*
 * The live checks behind the setup. Each one shares a cache entry between the
 * step that polls it and the stage preview that shows it, and each reports a
 * failure as data (see `quiet`) so a poll never toasts.
 */

const CHECK_MS = 10_000;
const VERIFY_MS = 8_000;
const INBOX_MS = 4_000;

/**
 * What a step waits for in the check. It polls until that is there: the DNS
 * step until every record resolves and Amazon SES has nothing left to
 * confirm, the test step until sending is ready.
 */
const WAITS_FOR = {
	records: (check: DomainCheck) =>
		check.verified && check.sending !== "pending",
	sending: (check: DomainCheck) => check.sending !== "pending",
};

/** Every record's live status, polled while a step `watch`es for something. */
export function useCheck(
	domainId: string | null,
	{
		enabled = true,
		watch,
	}: { enabled?: boolean; watch?: keyof typeof WAITS_FOR } = {},
) {
	return useQuery({
		queryKey: ["onboarding", "check", domainId],
		queryFn: () => quiet(client.domains.check({ id: domainId as string })),
		enabled: enabled && Boolean(domainId),
		staleTime: 5_000,
		refetchInterval: (query) => {
			const result = query.state.data;
			if (!watch || (result?.ok && WAITS_FOR[watch](result.data))) return false;
			return CHECK_MS;
		},
		refetchOnWindowFocus: Boolean(watch),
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

/**
 * What we can tell about a domain before it is claimed. With `enabled` off it
 * only reads what the domain step already looked up.
 */
export function useInspect(
	name: string | null,
	{ enabled = true }: { enabled?: boolean } = {},
) {
	return useQuery({
		queryKey: ["onboarding", "inspect", name],
		queryFn: () => quiet(client.domains.inspect({ name: name as string })),
		enabled: enabled && Boolean(name),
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

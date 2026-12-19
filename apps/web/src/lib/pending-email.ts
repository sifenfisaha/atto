"use client";

import { useEffect, useState } from "react";

/**
 * The address waiting for its emailed code, kept for the browser tab
 * (sessionStorage) so a refresh on the code step comes back to it. Only the
 * address: the password the code goes with stays in memory, so after a
 * refresh the code step asks for it again.
 */
export function usePendingEmail(flow: "sign-up" | "sign-in") {
	const key = `atto-pending-${flow}`;
	const [email, setEmail] = useState<string | null>(null);
	// sessionStorage only exists in the browser, so it is read after mounting.
	useEffect(() => setEmail(sessionStorage.getItem(key)), [key]);
	return {
		email,
		/** Starts waiting for a code to this address, or stops (null). */
		set: (next: string | null) => {
			if (next === null) sessionStorage.removeItem(key);
			else sessionStorage.setItem(key, next);
			setEmail(next);
		},
		/** Stops waiting without redrawing, on the way to another page. */
		forget: () => sessionStorage.removeItem(key),
	};
}

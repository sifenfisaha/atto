/**
 * Where things live. The site is static, so these are fixed at build time;
 * change them here when a domain changes.
 */
export const PRODUCT = "Atto";

/** This site's own public address. */
export const SITE_URL =
	process.env.NEXT_PUBLIC_SITE_URL ?? "https://atto.seefun.dev";

/** The mail app: sign-in, and the API that receives access requests. */
export const APP_URL =
	process.env.NEXT_PUBLIC_APP_URL ?? "https://mail.seefun.dev";

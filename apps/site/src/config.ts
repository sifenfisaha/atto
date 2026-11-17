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

/**
 * Who the terms and the privacy policy name. Shown publicly on /terms and
 * /privacy, so change them here and redeploy the site.
 */
export const LEGAL = {
	/** The person responsible for the service and for the data it holds. */
	operator: "Sifen Fisaha",
	/** One address for support, privacy requests and abuse reports. */
	contact: "support@seefun.dev",
	/** Shown as "Last updated". Change it whenever either page changes. */
	updated: "17 November 2026",
};

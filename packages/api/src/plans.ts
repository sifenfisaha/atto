/** Product name, shown in the interface and used in DNS verification records. */
export const PRODUCT = "Atto";

/** The marketing site, which is a separate app on its own domain. */
export const SITE_URL = "https://atto.seefun.dev";

/**
 * Origins allowed to send access requests to this app from a browser: the
 * marketing site, and a local copy of it during development.
 */
export const SITE_ORIGINS = [SITE_URL, "http://localhost:3011"];

/** Host label of the TXT record that proves a customer controls a domain. */
export const VERIFY_LABEL = "_atto-verify";
export const verifyValue = (token: string) => `atto-verify=${token}`;

export type Plan = {
	label: string;
	maxDomains: number;
	maxAddresses: number;
	/** Storage per address, in bytes. */
	storageBytes: number;
	/** People one address may write to in 24 hours. */
	dailyRecipients: number;
	/** People the whole workspace may write to in 24 hours. */
	dailyRecipientsWorkspace: number;
	/** People one message may be addressed to. */
	maxRecipientsPerMessage: number;
};

const GB = 1024 ** 3;

export const PLANS: Record<string, Plan> = {
	beta: {
		label: "Private beta",
		maxDomains: 3,
		maxAddresses: 10,
		storageBytes: 5 * GB,
		dailyRecipients: 200,
		dailyRecipientsWorkspace: 600,
		maxRecipientsPerMessage: 50,
	},
	/** The service operator's own workspace. */
	internal: {
		label: "Internal",
		maxDomains: 50,
		maxAddresses: 500,
		storageBytes: 50 * GB,
		dailyRecipients: 2000,
		dailyRecipientsWorkspace: 10_000,
		maxRecipientsPerMessage: 100,
	},
};

export const planFor = (name: string): Plan =>
	PLANS[name] ?? (PLANS.beta as Plan);

/**
 * A new workspace starts with lower sending limits. Everyone shares the mail
 * server's reputation, so an account has to be around for a while before it
 * can send in volume.
 */
export const WARM_UP = {
	days: 7,
	dailyRecipients: 50,
	dailyRecipientsWorkspace: 100,
};

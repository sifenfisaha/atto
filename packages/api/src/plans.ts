/** Product name, shown in the interface and used in DNS verification records. */
export const PRODUCT = "Seefun Mail";

/** Host label of the TXT record that proves a customer controls a domain. */
export const VERIFY_LABEL = "_seefun-verify";
export const verifyValue = (token: string) => `seefun-verify=${token}`;

export type Plan = {
	label: string;
	maxDomains: number;
	maxAddresses: number;
	/** Storage per address, in bytes. */
	storageBytes: number;
};

const GB = 1024 ** 3;

export const PLANS: Record<string, Plan> = {
	beta: {
		label: "Private beta",
		maxDomains: 3,
		maxAddresses: 10,
		storageBytes: 5 * GB,
	},
	/** The service operator's own workspace. */
	internal: {
		label: "Internal",
		maxDomains: 50,
		maxAddresses: 500,
		storageBytes: 50 * GB,
	},
};

export const planFor = (name: string): Plan =>
	PLANS[name] ?? (PLANS.beta as Plan);

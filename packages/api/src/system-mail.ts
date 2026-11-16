import { createHmac } from "node:crypto";

import { createAccount, listAccounts, listDomains } from "@mail/jmap/admin";
import { JmapClient } from "@mail/jmap/client";
import { listIdentities, sendEmail, setIdentityName } from "@mail/jmap/mail";

import type { MailConfig } from "./context";
import { adminClient } from "./mail";
import { PRODUCT } from "./plans";

/**
 * Mail the service itself sends: invites and password resets. It goes out
 * through the service's own mail server, from no-reply@<the operator's domain>.
 */
const SENDER = "no-reply";

/** The sender's password is derived from the app secret, so nothing is stored. */
const senderPassword = (mail: MailConfig) =>
	createHmac("sha256", mail.secretKey)
		.update("system-sender:v1")
		.digest("base64url");

let ready: Promise<JmapClient> | null = null;

async function sender(mail: MailConfig): Promise<JmapClient> {
	const domainName = mail.adminUser.split("@")[1];
	if (!domainName)
		throw new Error("The mail server admin has no domain to send from");
	const email = `${SENDER}@${domainName}`;
	const admin = adminClient(mail);

	const accounts = await listAccounts(admin);
	if (!accounts.some((account) => account.email === email)) {
		const owner = (await listDomains(admin)).find((d) => d.name === domainName);
		if (!owner)
			throw new Error(`The mail server does not handle ${domainName}`);
		await createAccount(admin, {
			name: SENDER,
			domainId: owner.id,
			displayName: PRODUCT,
			password: senderPassword(mail),
		});
	}
	const client = new JmapClient({
		baseUrl: mail.url,
		username: email,
		password: senderPassword(mail),
	});
	// The sender's name follows the product name, including after a rename.
	for (const identity of await listIdentities(client)) {
		if (identity.email === email && identity.name !== PRODUCT) {
			await setIdentityName(client, identity.id, PRODUCT);
		}
	}
	return client;
}

export async function sendSystemMail(
	mail: MailConfig,
	message: { to: string; subject: string; text: string },
) {
	ready ??= sender(mail);
	let client: JmapClient;
	try {
		client = await ready;
	} catch (error) {
		ready = null; // Try setting the sender up again next time.
		throw error;
	}
	await sendEmail(client, {
		to: [{ name: null, email: message.to }],
		subject: message.subject,
		text: message.text,
	});
}

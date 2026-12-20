import { createMailConfig } from "@mail/api/context";
import { network } from "@mail/api/network";
import { PRODUCT } from "@mail/api/plans";
import { createStorageConfig } from "@mail/api/storage";
import { sendSystemMail } from "@mail/api/system-mail";
import { createAuth } from "@mail/auth";
import { createDb } from "@mail/db";

import { ENV } from "./env.server";

// Lets "Import old mail" reach the dev mail server. A production build drops
// this branch: Next replaces NODE_ENV with "production" when it builds.
if (process.env.NODE_ENV !== "production" && ENV.IMPORT_ALLOW_PRIVATE_HOSTS)
	network.allowInternal = true;

export const db = createDb(ENV);
export const mailConfig = createMailConfig(ENV);
/** Null when no bucket is configured; uploads are then switched off. */
export const storageConfig = createStorageConfig(ENV);
export const auth = createAuth(ENV, db, {
	productName: PRODUCT,
	sendMail: (message) => sendSystemMail(mailConfig, message),
});

import { createMailConfig } from "@mail/api/context";
import { PRODUCT } from "@mail/api/plans";
import { sendSystemMail } from "@mail/api/system-mail";
import { createAuth } from "@mail/auth";
import { createDb } from "@mail/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const mailConfig = createMailConfig(ENV);
export const auth = createAuth(ENV, db, {
	productName: PRODUCT,
	sendMail: (message) => sendSystemMail(mailConfig, message),
});

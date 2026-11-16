import { createAuth } from "@mail/auth";
import { createDb } from "@mail/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);

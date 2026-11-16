import type { RouterClient } from "@orpc/server";

import { publicProcedure } from "../index";
import { addressesRouter, setupRouter } from "./addresses";
import { domainsRouter } from "./domains";
import { mailRouter } from "./mail";

export const appRouter = {
	healthCheck: publicProcedure.handler(() => "OK"),
	setup: setupRouter,
	addresses: addressesRouter,
	domains: domainsRouter,
	mail: mailRouter,
};
export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;

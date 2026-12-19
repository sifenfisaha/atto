import type { RouterClient } from "@orpc/server";

import { publicProcedure } from "../index";
import { addressesRouter } from "./addresses";
import { domainsRouter } from "./domains";
import { mailRouter } from "./mail";
import { onboardingRouter } from "./onboarding";
import {
	accessRouter,
	adminRouter,
	setupRouter,
	workspaceRouter,
} from "./workspace";

export const appRouter = {
	healthCheck: publicProcedure.handler(() => "OK"),
	setup: setupRouter,
	access: accessRouter,
	workspace: workspaceRouter,
	onboarding: onboardingRouter,
	addresses: addressesRouter,
	domains: domainsRouter,
	mail: mailRouter,
	admin: adminRouter,
};
export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;

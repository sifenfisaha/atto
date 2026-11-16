import { varlockNextConfigPlugin } from "@varlock/nextjs-integration/plugin";

// The Docker image resolves the env at boot through varlock/auto-load
const withVarlock = varlockNextConfigPlugin({ freezeIntoBundle: false });

import type { NextConfig } from "next";

import { withPwa } from "./pwa.config";

const nextConfig: NextConfig = {
	reactCompiler: true,
	devIndicators: false,
	output: "standalone",
	// The startup migration reads these SQL files, so they must ship in the bundle.
	outputFileTracingIncludes: {
		"/*": ["../../packages/db/src/migrations/**/*"],
	},
};

export default withVarlock(withPwa(nextConfig));

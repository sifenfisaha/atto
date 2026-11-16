/**
 * Runs once when the server starts. Node-only work lives in its own module so
 * it is never bundled for other runtimes.
 */
export async function register() {
	if (process.env.NEXT_RUNTIME === "nodejs") {
		await import("./instrumentation.node");
	}
}

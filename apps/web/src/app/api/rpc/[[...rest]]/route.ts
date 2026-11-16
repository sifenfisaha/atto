import { SITE_ORIGINS } from "@mail/api/plans";
import { appRouter } from "@mail/api/routers/index";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIReferencePlugin } from "@orpc/openapi/plugins";
import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import type { NextRequest } from "next/server";

import { createContext } from "../../../../context";

const rpcHandler = new RPCHandler(appRouter, {
	interceptors: [
		onError((error) => {
			console.error(error);
		}),
	],
});
const apiHandler = new OpenAPIHandler(appRouter, {
	plugins: [
		new OpenAPIReferencePlugin({
			schemaConverters: [new ZodToJsonSchemaConverter()],
		}),
	],
	interceptors: [
		onError((error) => {
			console.error(error);
		}),
	],
});

/**
 * The marketing site is a separate origin, and its access form posts here
 * from the visitor's browser. Only that one public endpoint is opened up, to
 * the site's own origins, and without cookies.
 */
function crossSiteHeaders(req: NextRequest): Record<string, string> | null {
	const origin = req.headers.get("origin");
	if (!origin || !SITE_ORIGINS.includes(origin)) return null;
	if (!req.nextUrl.pathname.endsWith("/api/rpc/access/request")) return null;
	return {
		"access-control-allow-origin": origin,
		"access-control-allow-methods": "POST, OPTIONS",
		"access-control-allow-headers": "content-type",
		"access-control-max-age": "86400",
		vary: "Origin",
	};
}

async function route(req: NextRequest) {
	const rpcResult = await rpcHandler.handle(req, {
		prefix: "/api/rpc",
		context: await createContext(req),
	});
	if (rpcResult.response) return rpcResult.response;

	const apiResult = await apiHandler.handle(req, {
		prefix: "/api/rpc/api-reference",
		context: await createContext(req),
	});
	if (apiResult.response) return apiResult.response;

	return new Response("Not found", { status: 404 });
}

async function handleRequest(req: NextRequest) {
	const response = await route(req);
	const extra = crossSiteHeaders(req);
	if (!extra) return response;
	const headers = new Headers(response.headers);
	for (const [key, value] of Object.entries(extra)) headers.set(key, value);
	return new Response(response.body, { status: response.status, headers });
}

/** Answers the browser's preflight check before a cross-site access request. */
export function OPTIONS(req: NextRequest) {
	const extra = crossSiteHeaders(req);
	return new Response(null, {
		status: extra ? 204 : 403,
		headers: extra ?? {},
	});
}

export const GET = handleRequest;
export const POST = handleRequest;
export const PUT = handleRequest;
export const PATCH = handleRequest;
export const DELETE = handleRequest;

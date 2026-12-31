import type { APIRoute } from "astro";

// Rendered once alongside the HTML; no server or third-party API needed.
export const GET: APIRoute = () =>
	new Response(
		JSON.stringify({
			version: import.meta.env.PUBLIC_SITE_VERSION || "development",
		}),
		{
			headers: { "Content-Type": "application/json; charset=utf-8" },
		},
	);

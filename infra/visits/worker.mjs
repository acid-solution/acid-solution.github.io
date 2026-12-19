const site = "https://acid-solution.github.io";

export default {
	async fetch(request, env) {
		if (new URL(request.url).pathname !== "/visits") {
			return new Response(null, { status: 404 });
		}
		if (request.headers.get("Origin") !== site) {
			return new Response(null, { status: 403 });
		}
		const headers = {
			"Access-Control-Allow-Origin": site,
			"Cache-Control": "no-store",
			"Vary": "Origin",
		};
		if (request.method === "OPTIONS") {
			return new Response(null, { status: 204, headers: {
				...headers,
				"Access-Control-Allow-Methods": "POST",
				"Access-Control-Allow-Headers": "Content-Type",
				"Access-Control-Max-Age": "600",
			} });
		}
		if (request.method !== "POST") {
			return new Response(null, { status: 405, headers: { ...headers, "Allow": "POST, OPTIONS" } });
		}
		if (request.headers.get("Content-Type") !== "application/json") {
			return new Response(null, { status: 415, headers });
		}
		try {
			const visits = await env.DB.prepare(
				"UPDATE site_visits SET visits = visits + 1 WHERE id = 1 AND visits < 9007199254740991 RETURNING visits",
			).first("visits");
			if (!Number.isSafeInteger(visits) || visits < 0) return new Response(null, { status: 503, headers });
			return Response.json({ visits }, { headers });
		} catch {
			return new Response(null, { status: 503, headers });
		}
	},
};

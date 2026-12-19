type SwupLike = { hooks: { on: (name: string, handler: () => void) => void } };

export function initVisits(): void {
	const rawEndpoint = import.meta.env.PUBLIC_VISITS_ENDPOINT?.trim();
	if (location.origin !== "https://acid-solution.github.io" || !rawEndpoint) return;

	let endpoint: URL;
	try {
		endpoint = new URL(rawEndpoint);
	} catch {
		return;
	}
	if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password ||
		endpoint.pathname !== "/visits" || endpoint.search || endpoint.hash) return;

	const state = window as Window & { swup?: SwupLike; siteVisitsInitialized?: boolean };
	if (state.siteVisitsInitialized || !document.querySelector("[data-visits]")) return;
	state.siteVisitsInitialized = true;
	let latest: number | undefined;

	function show(): void {
		const line = document.querySelector<HTMLElement>("[data-visits]");
		const value = line?.querySelector<HTMLElement>("[data-visits-value]");
		if (!line || !value || latest === undefined) return;
		value.textContent = latest.toLocaleString("zh-CN");
		line.hidden = false;
	}

	async function count(): Promise<void> {
		show();
		try {
			const response = await fetch(endpoint, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				credentials: "omit",
				referrerPolicy: "no-referrer",
				redirect: "error",
				cache: "no-store",
				signal: AbortSignal.timeout(4000),
			});
			if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) return;
			const data: { visits?: unknown } | null = await response.json();
			const n = data?.visits;
			if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) return;
			latest = Math.max(latest ?? 0, n);
			show();
		} catch {
			// A failed request leaves the last count visible. Do not retry a write.
		}
	}
	void count();
	const hook = () => state.swup?.hooks.on("page:view", () => void count());
	if (state.swup) hook();
	else document.addEventListener("swup:enable", hook, { once: true });
}

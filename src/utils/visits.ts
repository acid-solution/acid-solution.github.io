// Send only a fixed path to GoatCounter. Never load JavaScript from the service.
const site = import.meta.env.PUBLIC_GOATCOUNTER_SITE?.trim().toLowerCase() || "acidsolution.goatcounter.com";
const origin = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.goatcounter\.com$/.test(site)
	? `https://${site}`
	: "";
const baselineText = import.meta.env.PUBLIC_VISITS_BASELINE?.trim() ?? "";
const baseline = /^\d+$/.test(baselineText) && Number.isSafeInteger(Number(baselineText))
	? Number(baselineText)
	: null;

function parseCount(payload: unknown): number | null {
	if (!payload || typeof payload !== "object" || !("count" in payload)) return null;
	const value = payload.count;
	// The public counter formats thousands with separators.
	if (
		typeof value !== "string" ||
		!/^\d+$|^\d{1,3}(?:[, .\u00a0\u202f]\d{3})+$/.test(value)
	) return null;
	const count = Number(value.replace(/\D/g, ""));
	return Number.isSafeInteger(count) ? count : null;
}

export function initVisits(): void {
	// Preview builds and copies of the site must not increment production traffic.
	if (location.origin !== new URL(import.meta.env.SITE).origin) return;
	const line = document.querySelector<HTMLElement>("[data-visits]");
	const value = line?.querySelector<HTMLElement>("[data-visits-value]");
	const label = line?.querySelector<HTMLElement>("[data-visits-label]");
	if (!line || !value || !label || !origin || line.dataset.visitsReady) return;
	line.dataset.visitsReady = "true";

	let highest = -1;
	let nextReadAt = 0;

	const show = (count: number, historicalOnly = false) => {
		if (!Number.isSafeInteger(count) || count < highest) return;
		highest = count;
		label.textContent = historicalOnly
			? "历史访问量"
			: baseline === null ? "换用新计数器后已访问" : "本站已被访问";
		value.textContent = count.toLocaleString("zh-CN");
		line.hidden = false;
	};
	if (baseline !== null) show(baseline, true);

	const read = async () => {
		if (Date.now() < nextReadAt) return;
		nextReadAt = Date.now() + 60_000;
		try {
			const response = await fetch(`${origin}/counter/TOTAL.json`, {
				credentials: "omit",
				referrerPolicy: "no-referrer",
				redirect: "error",
				signal: AbortSignal.timeout(8000),
			});
			if (!response.ok) return;
			const count = parseCount(await response.json());
			if (count !== null) show((baseline ?? 0) + count);
		} catch {
			// Keep the last verified number when the counter is offline or blocked.
		}
	};

	const count = () => {
		// A GET to the 1×1 tracking pixel. We don't use the response or send cookies.
		void fetch(`${origin}/count?p=%2F&rnd=${Math.random().toString(36).slice(2)}`, {
			mode: "no-cors",
			credentials: "omit",
			referrerPolicy: "no-referrer",
			redirect: "error",
			keepalive: true,
		}).catch(() => {});
		void read();
	};

	count();
	// @swup/astro emits this after each client-side navigation.
	document.addEventListener("astro:page-load", count);
}

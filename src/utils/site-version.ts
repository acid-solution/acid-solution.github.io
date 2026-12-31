// Swup caches whole HTML documents in memory. Keep that cache, but invalidate
// it when the static version marker announces a different deployment.
type Visit = { cache: { read: boolean; write: boolean } };
type SwupLike = {
	cache: { clear: () => void };
	hooks: {
		on: (name: string, handler: (visit: Visit) => unknown) => void;
	};
};

const getSwup = () => (window as unknown as { swup?: SwupLike }).swup;
const VERSION_PARAM = "__blog_version";
const RELOAD_PARAM = "__blog_refresh";
const CHECK_INTERVAL = 60_000;
const CHECK_COOLDOWN = 10_000;
const REQUEST_TIMEOUT = 2_500;

function pageVersion(doc: Document): string | undefined {
	return doc.querySelector<HTMLMetaElement>('meta[name="site-version"]')
		?.content;
}

async function freshFetch(url: URL): Promise<Response> {
	const controller = new AbortController();
	const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
	try {
		return await fetch(url, { cache: "no-store", signal: controller.signal });
	} finally {
		window.clearTimeout(timer);
	}
}

function cleanVersionParams(): void {
	const url = new URL(window.location.href);
	if (
		url.searchParams.has(VERSION_PARAM) ||
		url.searchParams.has(RELOAD_PARAM)
	) {
		url.searchParams.delete(VERSION_PARAM);
		url.searchParams.delete(RELOAD_PARAM);
		window.history.replaceState(window.history.state, "", url);
	}
}

function canRefresh(): boolean {
	// Do not unexpectedly stop the persistent music player or discard text
	// someone is entering (e.g. the comment iframe). Retry after pause/focus.
	const mediaPlaying = Array.from(
		document.querySelectorAll<HTMLMediaElement>("audio, video"),
	).some((media) => !media.paused && !media.ended);
	const editing = document.activeElement?.matches(
		"input, textarea, select, [contenteditable]:not([contenteditable=false]), iframe",
	);
	return !document.hidden && !mediaPlaying && !editing;
}

export function initSiteVersion(): void {
	// Swup may re-execute inline Astro module scripts. The outer document
	// survives page swaps, so one marker prevents duplicate listeners.
	if (document.documentElement.dataset.blogVersionMonitor) return;
	document.documentElement.dataset.blogVersionMonitor = "true";
	// Remember the document's original build, not a meta tag later replaced
	// by Swup's head plugin. A full refresh is also needed for new JS/CSS.
	const loaded = pageVersion(document);
	if (!loaded || loaded === "development") return;

	const initialUrl = new URL(window.location.href);
	const lastAttempt = Number(initialUrl.searchParams.get(RELOAD_PARAM)) || 0;
	cleanVersionParams();

	let lastCheck = 0;
	let checking: Promise<void> | undefined;
	let latest = loaded;
	let navigating = false;
	let refreshing = false;
	let invalidated = false;

	const check = (): Promise<void> => {
		if (checking) return checking;
		if (Date.now() - lastCheck < CHECK_COOLDOWN) return Promise.resolve();
		lastCheck = Date.now();
		checking = (async () => {
			try {
				const url = new URL(
					`${import.meta.env.BASE_URL}version.json`,
					window.location.origin,
				);
				// A unique URL avoids a stale CDN copy of the version marker;
				// no-store also bypasses the browser's HTTP cache.
				url.searchParams.set("_", String(Date.now()));
				const response = await freshFetch(url);
				if (!response.ok) return;
				const data: unknown = await response.json();
				if (
					typeof data !== "object" ||
					data === null ||
					!("version" in data) ||
					typeof data.version !== "string" ||
					!/^[a-zA-Z0-9_-]{1,100}$/.test(data.version)
				)
					return;
				latest = data.version;
				if (latest !== loaded && !invalidated) {
					getSwup()?.cache.clear();
					invalidated = true;
				}
			} catch {
				// Offline/temporarily unreachable: the existing page still works.
			}
		})().finally(() => {
			checking = undefined;
		});
		return checking;
	};

	const refresh = async (): Promise<void> => {
		if (
			latest === loaded ||
			navigating ||
			refreshing ||
			!canRefresh() ||
			(Date.now() - lastAttempt < CHECK_INTERVAL && lastAttempt > 0)
		)
			return;
		refreshing = true;
		const original = window.location.href;
		const target = new URL(original);
		const version = latest;
		// GitHub Pages HTML has its own HTTP cache. A distinct navigation URL
		// avoids it; remove these private parameters once the new page loads.
		target.searchParams.set(VERSION_PARAM, version);
		target.searchParams.set(RELOAD_PARAM, String(Date.now()));
		try {
			// During CDN propagation the marker may be newer than the HTML.
			// Verify the actual document first to avoid pointless reload loops.
			const response = await freshFetch(target);
			if (!response.ok) return;
			const html = await response.text();
			const next = new DOMParser().parseFromString(html, "text/html");
			if (
				pageVersion(next) === version &&
				window.location.href === original &&
				!navigating &&
				canRefresh()
			) {
				getSwup()?.cache.clear();
				window.location.replace(target);
			}
		} catch {
			// Try again on the next visible check, never block normal browsing.
		} finally {
			refreshing = false;
		}
	};

	const checkAndRefresh = async () => {
		if (document.hidden) return;
		await check();
		await refresh();
	};

	const setup = () => {
		const swup = getSwup();
		if (!swup) return;
		swup.hooks.on("visit:start", async (visit) => {
			navigating = true;
			await check();
			if (latest !== loaded) {
				swup.cache.clear();
				visit.cache.read = false;
				visit.cache.write = false;
			}
		});
		swup.hooks.on("visit:end", () => {
			navigating = false;
			void refresh();
		});
		swup.hooks.on("visit:abort", () => {
			navigating = false;
		});
	};
	if (getSwup()) setup();
	else document.addEventListener("swup:enable", setup, { once: true });

	window.addEventListener("focus", () => void checkAndRefresh());
	window.addEventListener("pageshow", () => void checkAndRefresh());
	document.addEventListener("visibilitychange", () => void checkAndRefresh());
	document.addEventListener("pause", () => void checkAndRefresh(), true);
	window.setInterval(() => void checkAndRefresh(), CHECK_INTERVAL);
	void checkAndRefresh();
}

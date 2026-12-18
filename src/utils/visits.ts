/**
 * The number of visits to the site, shown under the links of the profile card.
 *
 * The number comes from 不蒜子 (busuanzi.ibruce.info), a free public counter that many
 * static blogs use. It adds up visits per site, told apart by the origin in the Referer
 * header, and answers each request with the total. Every request counts as one visit, so
 * one is made for each full page load and one for each in-site navigation. Only the
 * site's origin is sent, never the address of the page.
 *
 * The service answers JSONP and allows no cross-origin requests, hence the script element.
 * Nothing of the service runs on this page. When it cannot be reached, the count stays
 * as it was on that page, or hidden if it never arrived.
 */

// The site uses swup for client-side navigation. Its global type is wrong,
// so describe the little bit that is used here.
type SwupLike = { hooks: { on: (name: string, handler: () => void) => void } };
const getSwup = () => (window as unknown as { swup?: SwupLike }).swup;

/** Run `handler` after swup has swapped in a new page. swup enables itself asynchronously. */
function onPageView(handler: () => void): void {
	if (getSwup()) {
		getSwup()?.hooks.on("page:view", handler);
	} else {
		document.addEventListener("swup:enable", () =>
			getSwup()?.hooks.on("page:view", handler),
		);
	}
}

const ENDPOINT = "https://busuanzi.ibruce.info/busuanzi?jsonpCallback=";
const ANSWER_TIMEOUT = 8000;
const RETRY_DELAY = 4000;

export function initVisits(): void {
	const line = document.querySelector<HTMLElement>("[data-visits]");
	const value = line?.querySelector<HTMLElement>("[data-visits-value]");
	if (!line || !value) return;

	// Astro inlines this script into the page, and swup runs inline scripts again after
	// every page visit. The card it lives in stays in the page, so a mark on it keeps the
	// counting from being set up a second time: without it every visit would add a listener.
	if (line.dataset.visitsReady) return;
	line.dataset.visitsReady = "true";

	let askedAgain = false;
	let retryTimer = 0;

	const count = () => {
		// The visitor moved on before the second attempt was due; that page counts on its own.
		window.clearTimeout(retryTimer);

		// The callback's name is part of the address, so it has to be new every time,
		// or a cached answer would call a function that no longer exists.
		const name = `SiteVisits_${Math.random().toString(36).slice(2)}`;
		const callbacks = window as unknown as Record<string, unknown>;
		let answered = false;
		callbacks[name] = (answer: { site_pv?: number }) => {
			answered = true;
			if (typeof answer?.site_pv !== "number") return;
			value.textContent = answer.site_pv.toLocaleString("zh-CN");
			line.hidden = false;
		};

		const script = document.createElement("script");
		// Whether it answered, failed or stayed out too long: the element and the callback
		// are of no further use.
		let timer = 0;
		const done = (failed: boolean) => {
			window.clearTimeout(timer);
			script.remove();
			delete callbacks[name];
			// A request that failed has not been counted, and a visitor whose first request
			// fails would see no count at all. So while nothing has been shown yet, ask once more.
			if (failed && !answered && line.hidden && !askedAgain) {
				askedAgain = true;
				retryTimer = window.setTimeout(count, RETRY_DELAY);
			}
		};
		script.addEventListener("load", () => done(!answered));
		script.addEventListener("error", () => done(true));
		timer = window.setTimeout(() => done(true), ANSWER_TIMEOUT);

		script.async = true;
		script.referrerPolicy = "origin";
		script.src = `${ENDPOINT}${name}`;
		document.head.append(script);
	};

	count();
	onPageView(count);
}

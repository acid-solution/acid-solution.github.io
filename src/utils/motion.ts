/**
 * Site-wide motion: the scroll reveal, the reading progress bar and the circular
 * theme reveal. The OS setting "reduce motion" is the master switch. When it is on,
 * every effect is skipped, here or in src/styles/motion.css.
 */

// The site uses swup for client-side navigation. Its global type is wrong,
// so describe the little bit that is used here.
type SwupLike = { hooks: { on: (name: string, handler: () => void) => void } };
const getSwup = () => (window as unknown as { swup?: SwupLike }).swup;

const reduceMotion = () =>
	window.matchMedia("(prefers-reduced-motion: reduce)");

/** False when the visitor asked their OS to reduce motion. */
export function motionEnabled(): boolean {
	return !reduceMotion().matches;
}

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

const REVEAL_CLASS = "theme-reveal";
let lastReveal = 0;

/**
 * Run `update` behind a circle that grows from the middle of `origin` until it covers
 * the page. Without the View Transitions API, or under reduced motion, `update` simply
 * runs at once.
 */
export function revealTheme(update: () => void, origin?: Element | null): void {
	const root = document.documentElement;
	if (!motionEnabled() || typeof document.startViewTransition !== "function") {
		update();
		return;
	}

	// The circle starts at the clicked button and has to reach the farthest corner.
	const rect = origin?.getBoundingClientRect();
	const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
	const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
	const radius = Math.hypot(
		Math.max(x, window.innerWidth - x),
		Math.max(y, window.innerHeight - y),
	);
	root.style.setProperty("--reveal-x", `${x}px`);
	root.style.setProperty("--reveal-y", `${y}px`);
	root.style.setProperty("--reveal-r", `${radius}px`);
	root.classList.add(REVEAL_CLASS);

	// Switching again while a circle is still opening abandons it for a new one, and
	// only the newest may remove the class, or the newer circle would lose its animation.
	lastReveal += 1;
	const current = lastReveal;
	const cleanUp = () => {
		if (current === lastReveal) {
			root.classList.remove(REVEAL_CLASS);
		}
	};
	try {
		const transition = document.startViewTransition(update);
		// `finished` rejects when the circle is skipped, which is fine.
		transition.finished.then(cleanUp, cleanUp);
	} catch {
		cleanUp();
		update();
	}
}

/*
 * Scroll reveal. An element carrying an empty `data-reveal` waits (`pending`) and rises
 * when it comes into view (`in`). See motion.css for the two states.
 *
 * Which elements wait depends on how they got into the page:
 *
 * - Content that is in the HTML when the page opens is only ever taken below the fold.
 *   The script may run after the browser has painted, so anything on screen is left
 *   untouched: nothing may disappear right after the page shows up.
 * - Content that arrives later (swup swapping the page, lists rendered in the browser)
 *   is never painted before this script sees it, so its first screen rises at once with
 *   a stagger and the rest waits. "First screen" is measured from the top of the page,
 *   because swup scrolls there only after it has swapped the content.
 *
 * A waiting item rises once its top is TRIGGER_MARGIN inside the viewport, checked once
 * per frame while scrolling. Smooth scrolling takes a few items over that line per frame
 * at most. Many at once means a jump (find in page, the End key), which is simply shown.
 */
const INSTANT_BATCH = 4;
const STAGGER_CAP = 5; // Items beyond this start together instead of ever later
const PAGE_DELAY = "150ms"; // Let swup's fade-in show the page before the items rise
const TRIGGER_MARGIN = 64; // Rising while still at the very edge would hardly be seen

export function initScrollReveal(): void {
	// Items this script still owns: waiting for the viewport (`pending`) or rising (`in`).
	const waiting = new Set<HTMLElement>();
	let frame = 0;
	let lastScrollY = window.scrollY;

	// Show an item as it is and hand it back: this is the only way out of the set.
	const release = (element: HTMLElement) => {
		waiting.delete(element);
		element.removeAttribute("data-reveal");
		element.style.removeProperty("--reveal-delay");
		element.style.removeProperty("--reveal-i");
	};

	const rise = (element: HTMLElement, index: number, delay = "0ms") => {
		element.style.setProperty("--reveal-delay", delay);
		element.style.setProperty(
			"--reveal-i",
			String(Math.min(index, STAGGER_CAP)),
		);
		element.dataset.reveal = "in";
	};

	const check = (upward: boolean) => {
		if (waiting.size === 0) return;
		// Behind the listener below, in case its event ever fails to arrive.
		if (!motionEnabled()) {
			showAll();
			return;
		}

		// At the end of the page nothing can scroll further in, so whatever is on screen is due.
		const atEnd =
			window.scrollY + window.innerHeight >=
			document.documentElement.scrollHeight - 1;
		const line = window.innerHeight - (atEnd ? 0 : TRIGGER_MARGIN);
		const due: HTMLElement[] = [];
		for (const element of waiting) {
			if (
				element.dataset.reveal === "pending" &&
				element.getBoundingClientRect().top < line
			) {
				due.push(element);
			}
		}
		if (due.length === 0) return;

		// The stagger follows the order on the page, so a row of items rises left to right.
		due.sort((a, b) =>
			a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
		);
		for (const [index, element] of due.entries()) {
			// Scrolling back up is not an arrival either.
			if (upward || due.length > INSTANT_BATCH) {
				release(element);
			} else {
				rise(element, index);
			}
		}
	};

	const scheduleCheck = (upward = false) => {
		if (frame) return;
		frame = requestAnimationFrame(() => {
			frame = 0;
			check(upward);
		});
	};

	// `release` takes each item out of the set, so the loop empties it as it goes.
	const showAll = () => {
		for (const element of waiting) {
			release(element);
		}
	};

	const adopt = (root: ParentNode, arriving: boolean, delay = "0ms") => {
		const found: HTMLElement[] = [];
		if (root instanceof HTMLElement && root.dataset.reveal === "") {
			found.push(root);
		}
		for (const element of root.querySelectorAll<HTMLElement>("[data-reveal]")) {
			if (element.dataset.reveal === "") {
				found.push(element);
			}
		}
		if (found.length === 0) return;

		// Measure everything before changing anything, so the page lays out only once.
		const tops = found.map(
			(element) => element.getBoundingClientRect().top + window.scrollY,
		);
		const limit = arriving
			? window.innerHeight
			: window.innerHeight + window.scrollY;
		const enabled = motionEnabled();
		for (const [index, element] of found.entries()) {
			if (!enabled) {
				release(element);
			} else if (tops[index] < limit) {
				if (arriving) {
					rise(element, index, delay);
				} else {
					release(element);
				}
			} else {
				element.dataset.reveal = "pending";
				waiting.add(element);
			}
		}
		scheduleCheck();
	};

	adopt(document, false);
	new MutationObserver((records) => {
		for (const record of records) {
			// swup swaps a page by replacing the children of main while it is still invisible.
			const pageSwap =
				record.target instanceof HTMLElement &&
				record.target.id === "swup-container";
			for (const node of record.addedNodes) {
				if (node instanceof Element) {
					adopt(node, true, pageSwap ? PAGE_DELAY : "0ms");
				}
			}
		}
	}).observe(document.body, { childList: true, subtree: true });

	window.addEventListener(
		"scroll",
		() => {
			const upward = window.scrollY < lastScrollY;
			lastScrollY = window.scrollY;
			scheduleCheck(upward);
		},
		{ passive: true },
	);
	window.addEventListener("resize", () => scheduleCheck());

	document.addEventListener("animationend", (event) => {
		const element = event.target;
		if (
			event.animationName === "motion-rise" &&
			element instanceof HTMLElement
		) {
			if (element.dataset.reveal === "in") {
				release(element);
			}
		}
	});

	onPageView(() => {
		// The previous page is gone, so drop its waiting elements to let them be collected.
		for (const element of waiting) {
			if (!element.isConnected) {
				waiting.delete(element);
			}
		}
	});

	reduceMotion().addEventListener("change", () => {
		// Turning motion off shows whatever was still waiting. Turning it back on needs
		// nothing: anything that arrived in the meantime was released as it came in.
		if (motionEnabled()) return;
		showAll();
	});
}

/*
 * Reading progress bar, on post pages only. Progress starts when the top of the article
 * passes the top of the viewport and ends when its bottom reaches the bottom.
 */
export function initReadingProgress(): void {
	const track = document.getElementById("reading-progress");
	const bar = document.getElementById("reading-progress-bar");
	if (!track || !bar) return;

	const update = () => {
		const article = document.getElementById("post-container");
		track.hidden = !article;
		if (!article) return;

		const rect = article.getBoundingClientRect();
		const start = window.scrollY + rect.top;
		// The page may end before the article's bottom can reach the bottom of the viewport.
		const lastLine = document.documentElement.scrollHeight - window.innerHeight;
		const span = Math.min(rect.height - window.innerHeight, lastLine - start);
		// A short article, or a page that cannot scroll far enough, goes by how much of it is on screen.
		let progress = (window.innerHeight - rect.top) / rect.height;
		if (span > 0) {
			progress = (window.scrollY - start) / span;
		}
		bar.style.transform = `scaleX(${Math.min(Math.max(progress, 0), 1)})`;
	};

	let frame = 0;
	const schedule = () => {
		if (frame) return;
		frame = requestAnimationFrame(() => {
			frame = 0;
			update();
		});
	};

	window.addEventListener("scroll", schedule, { passive: true });
	window.addEventListener("resize", schedule);
	window.addEventListener("load", update);
	onPageView(update);
	update();
}

export function initMotion(): void {
	initScrollReveal();
	initReadingProgress();
}

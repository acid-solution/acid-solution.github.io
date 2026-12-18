/**
 * Pulls a Bangumi user's anime collections into the site: the list into
 * src/data/bangumi.json and the covers into public/bangumi/, as plain files that the
 * /bangumi/ page reads at build time.
 *
 * It is meant to run on GitHub Actions (.github/workflows/bangumi-sync.yml). The
 * visitor's browser is never asked to reach bgm.tv, because the API and its image host
 * are not reachable from every network.
 *
 * Every request is made before anything is written, so a failed run leaves the previous
 * data as it is. Covers already on disk are not downloaded again, and the data file
 * holds no timestamp, so a run where nothing changed produces no diff.
 *
 * Options, for tests: --data <file>, --images <dir>, --summary <file>, and the
 * environment variable BANGUMI_API for the API's base URL.
 */

import { existsSync } from "node:fs";
import { appendFile, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import sharp from "sharp";

// The Bangumi user to follow: a numeric ID or a username, as in bgm.tv/user/<user>.
const USER = "1175001";

const API = "https://api.bgm.tv";
const AGENT =
	"acid-solution-blog-bangumi-sync/1.0 (https://github.com/acid-solution/acid-solution.github.io)";
const DATA_FILE = "src/data/bangumi.json";
const IMAGE_DIR = "public/bangumi";
const ANIME = 2; // subject_type: 1 book, 2 anime, 3 music, 4 game, 6 real
const PAGE_SIZE = 50; // the most the API returns in one response
const COVER_WIDTH = 320; // twice the widest a cover is shown at
const AVATAR_WIDTH = 160;
const DOWNLOADS_AT_ONCE = 4;

// The tabs of the page, in order. `limit` caps how many items are stored per tab, so a
// long list cannot grow the repository without bound.
const STATUSES = [
	{ id: 3, key: "doing", limit: 100 },
	{ id: 1, key: "wish", limit: 100 },
	{ id: 2, key: "watched", limit: 100 },
	{ id: 4, key: "onhold", limit: 50 },
	{ id: 5, key: "dropped", limit: 50 },
];

const sleep = (ms) =>
	new Promise((resolve) => {
		setTimeout(resolve, ms);
	});

function argument(name, fallback) {
	const index = process.argv.indexOf(name);
	return index === -1 ? fallback : process.argv[index + 1];
}

/** GET a URL with retries. Bangumi turns requests away that carry no User-Agent. */
async function request(url, { tries = 3, timeout = 30_000 } = {}) {
	let failure;
	for (let attempt = 1; attempt <= tries; attempt++) {
		let response;
		try {
			response = await fetch(url, {
				headers: { "User-Agent": AGENT },
				signal: AbortSignal.timeout(timeout),
			});
		} catch (error) {
			failure = error instanceof Error ? error : new Error(String(error));
		}
		if (response) {
			if (response.ok) {
				return response;
			}
			failure = new Error(`HTTP ${response.status} from ${url}`);
			// A rejected request will be rejected again; only trouble on the line is worth another try.
			if (response.status !== 429 && response.status < 500) {
				throw failure;
			}
		}
		if (attempt < tries) {
			await sleep(2000 * attempt);
		}
	}
	throw failure;
}

const getJson = async (url) => (await request(url)).json();

async function download(url) {
	const response = await request(url, { tries: 2, timeout: 60_000 });
	return Buffer.from(await response.arrayBuffer());
}

/** One tab's collection, most recent first, cut to the tab's limit. */
async function listCollection(api, user, status) {
	const items = [];
	let total = 0;
	while (items.length < status.limit) {
		const query = new URLSearchParams({
			subject_type: String(ANIME),
			type: String(status.id),
			limit: String(PAGE_SIZE),
			offset: String(items.length),
		});
		const page = await getJson(`${api}/v0/users/${user}/collections?${query}`);
		const batch = Array.isArray(page?.data) ? page.data : [];
		items.push(...batch);
		total = Number(page?.total) || 0;
		if (batch.length === 0 || items.length >= total) {
			break;
		}
		await sleep(300); // go easy on the API between pages
	}
	return { total, items: items.slice(0, status.limit) };
}

function toEntry(item) {
	const subject = item.subject ?? {};
	const original = typeof subject.name === "string" ? subject.name : "";
	const title = subject.name_cn || original;
	const episodes =
		typeof subject.eps === "number" && subject.eps > 0 ? subject.eps : null;
	const images = subject.images ?? {};
	return {
		id: subject.id ?? item.subject_id,
		status: item.type,
		title,
		...(original && original !== title ? { original } : {}),
		date: subject.date ?? "",
		rate: item.rate ?? 0,
		progress: item.ep_status ?? 0,
		episodes,
		score: Number(subject.score) || 0,
		updated: item.updated_at ?? "",
		cover: null,
		coverUrl: images.large || images.common || images.medium || "",
	};
}

/** Run `worker` over `items`, at most `limit` at a time, and keep the results in order. */
async function mapLimit(items, limit, worker) {
	const results = new Array(items.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, async () => {
			while (next < items.length) {
				const index = next;
				next += 1;
				results[index] = await worker(items[index], index);
			}
		}),
	);
	return results;
}

/** Shrink an image to at most `width` pixels wide and store it as WebP. */
async function storeImage(bytes, file, width) {
	const { data, info } = await sharp(bytes)
		.resize({ width, withoutEnlargement: true })
		.webp({ quality: 82 })
		.toBuffer({ resolveWithObject: true });
	await writeFile(file, data);
	return { width: info.width, height: info.height };
}

async function sizeOf(file) {
	const { width, height } = await sharp(file).metadata();
	return { width, height };
}

async function sync(options) {
	const api = process.env.BANGUMI_API || API;
	const urlOf = (file) =>
		`/${path.relative("public", file).split(path.sep).join("/")}`;

	const user = await getJson(`${api}/v0/users/${options.user}`);

	const counts = {};
	const entries = [];
	for (const status of STATUSES) {
		const { total, items } = await listCollection(api, options.user, status);
		counts[status.key] = total;
		entries.push(...items.map(toEntry));
		await sleep(300);
	}

	// Everything has been fetched by now, so from here on nothing can leave the data half replaced.
	await mkdir(options.images, { recursive: true });

	const failures = [];
	const avatarFile = path.join(options.images, "avatar.webp");
	let avatar = null;
	const avatarUrl = user.avatar?.large || user.avatar?.medium;
	if (avatarUrl || existsSync(avatarFile)) {
		try {
			if (!existsSync(avatarFile)) {
				await storeImage(await download(avatarUrl), avatarFile, AVATAR_WIDTH);
			}
			avatar = urlOf(avatarFile);
		} catch (error) {
			failures.push(`avatar: ${error.message}`);
		}
	}

	const tally = { downloaded: 0, unchanged: 0, failed: 0 };
	await mapLimit(entries, DOWNLOADS_AT_ONCE, async (entry) => {
		const file = path.join(options.images, `${entry.id}.webp`);
		try {
			if (existsSync(file)) {
				entry.cover = { src: urlOf(file), ...(await sizeOf(file)) };
				tally.unchanged += 1;
			} else if (entry.coverUrl) {
				const size = await storeImage(
					await download(entry.coverUrl),
					file,
					COVER_WIDTH,
				);
				entry.cover = { src: urlOf(file), ...size };
				tally.downloaded += 1;
			} else {
				tally.failed += 1;
				failures.push(`${entry.id}: no cover on Bangumi`);
			}
		} catch (error) {
			// One missing cover must not hold back the rest of the list.
			tally.failed += 1;
			failures.push(`${entry.id}: ${error.message}`);
		}
	});
	for (const entry of entries) {
		delete entry.coverUrl;
	}

	// Covers of items that are no longer listed would otherwise pile up.
	const wanted = new Set([
		"avatar.webp",
		...entries.map((entry) => `${entry.id}.webp`),
	]);
	for (const name of await readdir(options.images)) {
		if (!wanted.has(name)) {
			await rm(path.join(options.images, name), { recursive: true });
		}
	}

	const data = {
		user: {
			id: user.id,
			username: user.username ?? "",
			nickname: user.nickname ?? "",
			avatar,
		},
		counts,
		items: entries,
	};
	await mkdir(path.dirname(options.data), { recursive: true });
	await writeFile(options.data, `${JSON.stringify(data, null, "\t")}\n`);

	const stored = (status) =>
		entries.filter((entry) => entry.status === status.id).length;
	return [
		`### Bangumi: ${data.user.nickname || data.user.username} (${data.user.id})`,
		"",
		"| Tab | On Bangumi | Stored |",
		"| --- | ---: | ---: |",
		...STATUSES.map(
			(status) =>
				`| ${status.key} | ${counts[status.key]} | ${stored(status)} |`,
		),
		"",
		`Covers: ${tally.downloaded} downloaded, ${tally.unchanged} already there, ${tally.failed} without one.`,
		...(failures.length
			? ["", "Problems:", ...failures.map((failure) => `- ${failure}`)]
			: []),
	].join("\n");
}

async function main() {
	const options = {
		user: argument("--user", USER),
		data: argument("--data", DATA_FILE),
		images: argument("--images", IMAGE_DIR),
		summary: argument("--summary", ""),
	};
	const writeSummary = (text) =>
		options.summary ? appendFile(options.summary, `${text}\n`) : undefined;
	try {
		const report = await sync(options);
		process.stdout.write(`${report}\n`);
		await writeSummary(report);
	} catch (error) {
		const report = [
			"### Bangumi sync failed",
			"",
			error instanceof Error ? error.message : String(error),
			"",
			"The previous data was left untouched.",
		].join("\n");
		process.stderr.write(`${report}\n`);
		await writeSummary(report);
		process.exitCode = 1;
	}
}

await main();

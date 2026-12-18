/**
 * Pulls a Bangumi user's anime collections into the site: the list into
 * src/data/bangumi.json and the covers into public/bangumi/, as plain files that the
 * /bangumi/ page reads at build time.
 *
 * It is meant to run on GitHub Actions (.github/workflows/data-sync.yml). The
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
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import {
	argument,
	download,
	getJson,
	mapLimit,
	removeOrphans,
	run,
	siteUrlOf,
	sizeOf,
	sleep,
	storeImage,
} from "./sync-utils.mjs";

// The Bangumi user to follow: a numeric ID or a username, as in bgm.tv/user/<user>.
const USER = "1175001";

const API = "https://api.bgm.tv";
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

async function sync() {
	const api = process.env.BANGUMI_API || API;
	const user = argument("--user", USER);
	const dataFile = argument("--data", DATA_FILE);
	const imageDir = argument("--images", IMAGE_DIR);

	const profile = await getJson(`${api}/v0/users/${user}`);

	const counts = {};
	const entries = [];
	for (const status of STATUSES) {
		const { total, items } = await listCollection(api, user, status);
		counts[status.key] = total;
		entries.push(...items.map(toEntry));
		await sleep(300);
	}

	// Everything has been fetched by now, so from here on nothing can leave the data half replaced.
	await mkdir(imageDir, { recursive: true });

	const failures = [];
	const avatarFile = path.join(imageDir, "avatar.webp");
	let avatar = null;
	const avatarUrl = profile.avatar?.large || profile.avatar?.medium;
	if (avatarUrl || existsSync(avatarFile)) {
		try {
			if (!existsSync(avatarFile)) {
				await storeImage(await download(avatarUrl), avatarFile, AVATAR_WIDTH);
			}
			avatar = siteUrlOf(avatarFile);
		} catch (error) {
			failures.push(`avatar: ${error.message}`);
		}
	}

	const tally = { downloaded: 0, unchanged: 0, failed: 0 };
	await mapLimit(entries, DOWNLOADS_AT_ONCE, async (entry) => {
		const file = path.join(imageDir, `${entry.id}.webp`);
		try {
			if (existsSync(file)) {
				entry.cover = { src: siteUrlOf(file), ...(await sizeOf(file)) };
				tally.unchanged += 1;
			} else if (entry.coverUrl) {
				const size = await storeImage(
					await download(entry.coverUrl),
					file,
					COVER_WIDTH,
				);
				entry.cover = { src: siteUrlOf(file), ...size };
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
		delete entry.coverUrl;
	});

	// Covers of items that are no longer listed would otherwise pile up.
	await removeOrphans(
		imageDir,
		(name) =>
			name === "avatar.webp" ||
			entries.some((entry) => name === `${entry.id}.webp`),
	);

	const data = {
		user: {
			id: profile.id,
			username: profile.username ?? "",
			nickname: profile.nickname ?? "",
			avatar,
		},
		counts,
		items: entries,
	};
	await mkdir(path.dirname(dataFile), { recursive: true });
	await writeFile(dataFile, `${JSON.stringify(data, null, "\t")}\n`);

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

await run("Bangumi sync", sync);

/**
 * Pulls NetEase playlists through a Meting API into the site: the song list into
 * src/data/music.json, the album covers into public/music/ and the lyrics into
 * public/music/lyrics/.
 *
 * What is deliberately not stored is the address of the audio. The link the API hands
 * out only redirects to one that expires within hours, so the page asks the same API
 * for it at the moment a song is played. Playback therefore still depends on the API
 * being up and on the song being available there; the list, the covers and the lyrics
 * do not.
 *
 * It is meant to run on GitHub Actions (.github/workflows/data-sync.yml). The lists are
 * read before anything is written, so a failed run leaves the previous data as it is.
 * Covers and lyrics already on disk are not fetched again, and the data file holds no
 * timestamp, so a run where nothing changed produces no diff.
 *
 * Options, for tests: --data <file>, --music <dir>, --summary <file>, and the
 * environment variable METING_API for the API's base URL.
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import {
	argument,
	download,
	getJson,
	getText,
	mapLimit,
	removeOrphans,
	request,
	run,
	siteUrlOf,
	sleep,
	storeImage,
} from "./sync-utils.mjs";

// The playlists to list. `title` is what the page shows when the service does not tell.
const PLAYLISTS = [{ server: "netease", id: "867609124", title: "我的歌单" }];

// The Meting API that serves the lists and, later, the audio. To play through your own
// deployment instead of the public one, change this one address.
const METING_API = "https://163.hyc.moe/";

const DATA_FILE = "src/data/music.json";
const MUSIC_DIR = "public/music";
const COVER_WIDTH = 320; // twice the widest a cover is shown at
const REQUESTS_AT_ONCE = 4;
const NETEASE = "https://music.163.com";

/** The id inside one of the indirect links the API hands out, as in `…?type=url&id=123`. */
function idOf(link) {
	return /[?&]id=(\d+)/.exec(String(link ?? ""))?.[1] ?? null;
}

const coverFile = (musicDir, song) =>
	path.join(musicDir, `cover-${song.server}-${song.coverId}.webp`);

/** One song of the list. Without an id there is nothing to play, so such an entry is left out. */
function toSong(entry, server) {
	const id = idOf(entry.url);
	if (!id) {
		return null;
	}
	const text = (value) => String(value ?? "").trim();
	return {
		id,
		server,
		title: text(entry.name),
		artist: text(entry.artist),
		album: text(entry.album),
		cover: null,
		lyrics: null,
		coverId: idOf(entry.pic),
	};
}

/**
 * NetEase's own page API tells the name of a playlist. It is not an official interface,
 * so when it says nothing the title from PLAYLISTS stands.
 */
async function titleOf(playlist) {
	if (playlist.server !== "netease") {
		return playlist.title;
	}
	try {
		const response = await request(
			`${NETEASE}/api/v6/playlist/detail?id=${playlist.id}&n=1000`,
			{ tries: 1, timeout: 15_000, headers: { Referer: `${NETEASE}/` } },
		);
		const name = (await response.json())?.playlist?.name;
		return typeof name === "string" && name.trim()
			? name.trim()
			: playlist.title;
	} catch {
		return playlist.title;
	}
}

async function sync() {
	const api = process.env.METING_API || METING_API;
	const dataFile = argument("--data", DATA_FILE);
	const musicDir = argument("--music", MUSIC_DIR);
	const link = (server, type, id, extra = "") =>
		`${api}?${new URLSearchParams({ server, type, id })}${extra}`;

	// The lists come first. If one of them cannot be read, nothing is written at all.
	const playlists = [];
	for (const playlist of PLAYLISTS) {
		const query = new URLSearchParams({ type: "playlist", id: playlist.id });
		const entries = await getJson(`${api}?${query}`);
		if (!Array.isArray(entries)) {
			throw new Error(`The answer for playlist ${playlist.id} is not a list`);
		}
		playlists.push({
			id: playlist.id,
			title: await titleOf(playlist),
			url:
				playlist.server === "netease"
					? `${NETEASE}/playlist?id=${playlist.id}`
					: "",
			songs: entries
				.map((entry) => toSong(entry, playlist.server))
				.filter(Boolean),
		});
		await sleep(300);
	}
	const songs = playlists.flatMap((playlist) => playlist.songs);

	await mkdir(musicDir, { recursive: true });

	const failures = [];
	// Songs often share one cover, so each cover is fetched once, for its first song.
	const covers = new Map();
	for (const song of songs) {
		if (song.coverId) {
			covers.set(`${song.server}:${song.coverId}`, song);
		}
	}
	// Taken down here, while the songs still know their cover id: this is what keeps
	// the covers from being cleaned up as leftovers further down.
	const coverNames = new Set(
		[...covers.values()].map((song) =>
			path.basename(coverFile(musicDir, song)),
		),
	);
	const coverTally = { downloaded: 0, alreadyThere: 0 };
	await mapLimit([...covers.values()], REQUESTS_AT_ONCE, async (song) => {
		const file = coverFile(musicDir, song);
		if (existsSync(file)) {
			coverTally.alreadyThere += 1;
			return;
		}
		try {
			await storeImage(
				await download(link(song.server, "pic", song.coverId)),
				file,
				COVER_WIDTH,
			);
			coverTally.downloaded += 1;
		} catch (error) {
			failures.push(`cover ${song.coverId} (${song.title}): ${error.message}`);
		}
	});

	const lyricDir = path.join(musicDir, "lyrics");
	await mkdir(lyricDir, { recursive: true });
	// A song that is in several lists needs its lyrics fetched only once. The service now
	// and then answers a song with nothing; the file is then simply left for a later run.
	const lyricSongs = new Map(
		songs.map((song) => [`${song.server}:${song.id}`, song]),
	);
	const lyricTally = { fetched: 0, alreadyThere: 0, empty: 0 };
	await mapLimit([...lyricSongs.values()], REQUESTS_AT_ONCE, async (song) => {
		const file = path.join(lyricDir, `${song.id}.txt`);
		if (existsSync(file)) {
			lyricTally.alreadyThere += 1;
			return;
		}
		try {
			const lyrics = (
				await getText(link(song.server, "lrc", song.id, "&format=lrc"))
			).trim();
			if (lyrics) {
				await writeFile(file, `${lyrics}\n`);
				lyricTally.fetched += 1;
			} else {
				lyricTally.empty += 1;
			}
		} catch (error) {
			failures.push(`lyrics ${song.id} (${song.title}): ${error.message}`);
		}
	});

	let withoutCover = 0;
	let withoutLyrics = 0;
	for (const song of songs) {
		const cover = song.coverId ? coverFile(musicDir, song) : null;
		const lyrics = path.join(lyricDir, `${song.id}.txt`);
		song.cover = cover && existsSync(cover) ? siteUrlOf(cover) : null;
		song.lyrics = existsSync(lyrics) ? siteUrlOf(lyrics) : null;
		withoutCover += song.cover ? 0 : 1;
		withoutLyrics += song.lyrics ? 0 : 1;
		delete song.coverId;
	}

	// Covers and lyrics of songs that are no longer listed would otherwise pile up.
	await removeOrphans(
		musicDir,
		(name) => name === "lyrics" || coverNames.has(name),
	);
	await removeOrphans(lyricDir, (name) =>
		songs.some((song) => name === `${song.id}.txt`),
	);

	await mkdir(path.dirname(dataFile), { recursive: true });
	await writeFile(
		dataFile,
		`${JSON.stringify({ api, playlists }, null, "\t")}\n`,
	);

	return [
		...playlists.map(
			(playlist) =>
				`### Music: ${playlist.title} (${playlist.songs.length} songs)`,
		),
		"",
		`Covers: ${covers.size} in all, ${coverTally.downloaded} downloaded, ${coverTally.alreadyThere} already there; ${songs.length - withoutCover} of ${songs.length} songs have one.`,
		`Lyrics: ${lyricTally.fetched} fetched, ${lyricTally.alreadyThere} already there${lyricTally.empty ? `, ${lyricTally.empty} came back empty` : ""}; ${songs.length - withoutLyrics} of ${songs.length} songs have some.`,
		...(failures.length
			? [
					"",
					"Problems:",
					...failures.slice(0, 20).map((failure) => `- ${failure}`),
					...(failures.length > 20
						? [`- … and ${failures.length - 20} more`]
						: []),
				]
			: []),
	].join("\n");
}

await run("Music sync", sync);

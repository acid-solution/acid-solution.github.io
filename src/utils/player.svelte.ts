import { untrack } from "svelte";

/**
 * The site's one music player, shared by the playlist page (MusicPage.svelte) and the
 * floating player (GlobalPlayer.svelte).
 *
 * The state below is what both of them show. The <audio> element belongs to
 * GlobalPlayer, which sits outside the page content so that playback goes on across
 * client-side navigation; it hands the element over through attachAudio, and the
 * commands act on the element directly. Acting inside the click, rather than from an
 * effect that watches the state, keeps the browser's rule that playback starts from a
 * user gesture.
 *
 * The address of the audio is stored nowhere. The Meting API named in the data file is
 * asked for it when a song is played, because the links it hands out expire within
 * hours. To play through another deployment of that API, change the address in
 * scripts/fetch-music.mjs and run a sync.
 */

/** One song, as src/data/music.json lists it. */
export type Song = {
	id: string;
	server: string;
	title: string;
	artist: string;
	album: string;
	cover: string | null;
	lyrics: string | null;
};

export const player = $state({
	/** Base URL of the API the songs are played through. */
	api: "",
	/** The songs that can be chosen from, in the order of the playlist page. */
	queue: [] as Song[],
	/** Position in the queue of the song chosen last. -1 until anything is played. */
	index: -1,
	playing: false,
	time: 0,
	duration: 0,
	volume: 1,
	volumeSupported: true,
	/** The current song could not be loaded. */
	failed: false,
	/** A short-lived message about the last failure, shown by both players. */
	notice: "",
	/** True while the playlist page shows the song itself, so the floating one steps aside. */
	pageOpen: false,
});

let audio: HTMLAudioElement | null = null;
let volumeRestored = false;
const VOLUME_KEY = "music-player-volume";

export function setVolume(volume: number) {
	if (!Number.isFinite(volume) || !player.volumeSupported) return;
	player.volume = Math.min(1, Math.max(0, volume));
	if (audio) audio.volume = player.volume;
	try {
		localStorage.setItem(VOLUME_KEY, String(player.volume));
	} catch {
		// Playback and volume control still work when storage is blocked.
	}
}

function attachVolume(element: HTMLAudioElement) {
	// Some mobile browsers leave output volume under system control.
	const probe = new Audio();
	probe.volume = 0.5;
	player.volumeSupported = probe.volume === 0.5;
	if (!player.volumeSupported) return;

	if (!volumeRestored) {
		volumeRestored = true;
		try {
			const stored = localStorage.getItem(VOLUME_KEY);
			const value = stored === null ? 1 : Number(stored);
			if (Number.isFinite(value) && value >= 0 && value <= 1) {
				player.volume = value;
			}
		} catch {
			// Keep the default volume.
		}
	}
	element.volume = player.volume;
}

export const current = (): Song | null =>
	player.index >= 0 ? (player.queue[player.index] ?? null) : null;

/** Where a song is played from. The API answers with a redirect to the audio file. */
export const sourceOf = (song: Song) =>
	`${player.api}?${new URLSearchParams({ server: song.server, type: "url", id: song.id })}`;

/** Give the player the element to play on. Called by GlobalPlayer.svelte. */
export function attachAudio(element: HTMLAudioElement | undefined) {
	audio = element ?? null;
	if (element) untrack(() => attachVolume(element));
	// A song may have been chosen before the element was there.
	if (audio && player.index >= 0 && !audio.getAttribute("src")) {
		load(player.playing);
	}
}

function start() {
	audio?.play().catch((error: unknown) => {
		// A load that gave way to a newer one is rejected with AbortError. The newer one reports for itself.
		if (!(error instanceof DOMException && error.name === "AbortError")) {
			player.playing = false;
		}
	});
}

/** Point the element at the current song. */
function load(playNow: boolean) {
	const song = current();
	if (!audio || !song) {
		return;
	}
	player.time = 0;
	player.duration = 0;
	player.failed = false;
	audio.src = sourceOf(song);
	if (playNow) {
		start();
	}
}

/** Play from a list. Picking the song that is current already pauses or resumes it. */
export function play(queue: Song[], index: number, api: string) {
	failures = 0;
	player.api = api;
	player.queue = queue;
	if (index === player.index && !player.failed) {
		toggle();
		return;
	}
	player.index = index;
	player.playing = true;
	load(true);
}

export function toggle() {
	failures = 0;
	const song = current();
	if (!audio || !song) {
		return;
	}
	// After a failure, or when nothing has been loaded yet, the song starts over.
	if (player.failed || audio.getAttribute("src") !== sourceOf(song)) {
		player.playing = true;
		load(true);
		return;
	}
	if (audio.paused) {
		player.playing = true;
		start();
	} else {
		audio.pause();
		player.playing = false;
	}
}

/** Step through the queue, around its ends. A song that is playing keeps playing. */
export function skip(step: number) {
	const { queue } = player;
	if (queue.length === 0) {
		return;
	}
	player.index = (player.index + step + queue.length) % queue.length;
	load(player.playing);
}

/** Called when a song has run to its end. The browser pauses at that point; the queue goes on. */
export function finish() {
	player.playing = true;
	skip(1);
}

export function seek(time: number) {
	if (!audio) {
		return;
	}
	audio.currentTime = time;
	player.time = audio.currentTime;
}

// One song failing is common enough, taken down or locked to a region. Several in a row
// means the API itself is in trouble, and going through the whole list would only keep
// the visitor waiting.
const MOST_FAILURES = 3;
let failures = 0;

/** Called by GlobalPlayer when the current song could not be loaded. */
export function reportFailure() {
	const song = current();
	if (!song) {
		return;
	}
	failures += 1;
	if (failures < MOST_FAILURES) {
		player.notice = `《${song.title}》暂时无法播放，已跳到下一首`;
		player.playing = true;
		skip(1);
	} else {
		player.failed = true;
		player.playing = false;
		player.notice = "连续几首歌都无法播放，可能是解析服务暂时不可用，已先停下";
	}
}

/** Called by GlobalPlayer once a song is actually playing. */
export function reportPlaying() {
	failures = 0;
}

export function formatTime(seconds: number) {
	if (!Number.isFinite(seconds) || seconds < 0) {
		return "0:00";
	}
	const whole = Math.floor(seconds);
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

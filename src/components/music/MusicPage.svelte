<script lang="ts">
import PlayerIcon from "@components/music/PlayerIcon.svelte";
import VolumeControl from "@components/music/VolumeControl.svelte";
import { activeLine, type LyricLine, parseLyrics } from "@utils/lyrics.ts";
import { motionEnabled } from "@utils/motion.ts";
import {
	formatTime,
	play,
	player,
	type Song,
	seek,
	skip,
	toggle,
} from "@utils/player.svelte.ts";
import { url } from "@utils/url-utils";
import { onMount } from "svelte";

let {
	api,
	title,
	href,
	songs,
}: { api: string; title: string; href: string; songs: Song[] } = $props();

const song = $derived(player.queue[player.index] ?? null);
const active = $derived(song?.id ?? null);
const progress = $derived(
	player.duration > 0 ? Math.min(player.time / player.duration, 1) : 0,
);

// While the handle is dragged it shows where it was put, not where the song is.
let dragging = false;
let draft = $state(0);
const shown = $derived(dragging ? draft : player.time);

// Lyrics are fetched when a song is first played, and kept for the visit.
let lyrics: LyricLine[] = $state([]);
const lyricIndex = $derived(activeLine(lyrics, player.time));
const lyricTime = $derived(lyricIndex >= 0 ? lyrics[lyricIndex].time : -1);
const lyricCache = new Map<string, string>();

let box: HTMLDivElement | undefined = $state();
// Until when the panel leaves the scrolling to the reader.
let holdUntil = 0;

onMount(() => {
	// Tells the floating player to step aside while this page shows the song itself.
	player.pageOpen = true;
	return () => {
		player.pageOpen = false;
	};
});

$effect(() => {
	const chosen = song;
	void showLyricsOf(chosen);
});

async function showLyricsOf(chosen: Song | null) {
	lyrics = [];
	if (!chosen?.lyrics) {
		return;
	}
	let text = lyricCache.get(chosen.lyrics);
	if (text === undefined) {
		try {
			const response = await fetch(url(chosen.lyrics));
			text = response.ok ? await response.text() : "";
		} catch {
			text = "";
		}
		lyricCache.set(chosen.lyrics, text);
	}
	// Another song may have been chosen while the file was on its way.
	if (player.queue[player.index] === chosen) {
		lyrics = parseLyrics(text);
	}
}

// Keeps the line being sung in the middle of the panel. A blank line stands for a
// pause between verses; there it is the next line to come that is centred.
$effect(() => {
	if (lyricTime < 0 || !box || Date.now() < holdUntil) {
		return;
	}
	let target = lyricIndex;
	while (target < lyrics.length && lyrics[target].text === "") {
		target += 1;
	}
	if (target === lyrics.length) {
		target = lyricIndex;
	}
	const line = box.querySelector<HTMLElement>(`[data-line="${target}"]`);
	if (!line) {
		return;
	}
	box.scrollTo({
		top: line.offsetTop - box.clientHeight / 2 + line.clientHeight / 2,
		behavior: motionEnabled() ? "smooth" : "auto",
	});
});

// Scrolling by hand pauses the following for a moment.
function hold() {
	holdUntil = Date.now() + 4000;
}
</script>

<section class="music" aria-label="歌单">
	<header class="music-header">
		<p class="music-kicker">PLAYLIST</p>
		<h1>歌单</h1>
		<p class="music-sub">
			<a href={href} target="_blank" rel="noopener">{title}</a>
			<span aria-hidden="true">·</span>
			<span>{songs.length} 首</span>
		</p>
	</header>

	<div class="now" class:playing={player.playing}>
		<div class="now-main">
			<div class="now-cover">
				{#if song?.cover}
					<img src={url(song.cover)} alt="" />
				{/if}
			</div>
			<p class="now-title">{song?.title ?? "选一首歌开始播放"}</p>
			<p class="now-artist">
				{song ? [song.artist, song.album].filter(Boolean).join(" · ") : "来自网易云音乐"}
			</p>
			<input
				class="seek"
				type="range"
				min="0"
				max={player.duration || 0}
				step="0.1"
				value={shown}
				disabled={!song || player.duration <= 0}
				aria-label="播放进度"
				style:--fill={`${progress * 100}%`}
				onpointerdown={() => (dragging = true)}
				onpointerup={() => (dragging = false)}
				onpointercancel={() => (dragging = false)}
				oninput={(event) => {
					draft = Number(event.currentTarget.value);
					seek(draft);
				}}
			/>
			<div class="now-time">
				<span>{formatTime(shown)}</span>
				<span>{formatTime(player.duration)}</span>
			</div>
			<div class="now-controls">
				<button type="button" class="control" aria-label="上一首" onclick={() => skip(-1)}>
					<PlayerIcon name="prev" />
				</button>
				<button
					type="button"
					class="control control-main"
					aria-label={player.playing ? "暂停" : "播放"}
					onclick={toggle}
				>
					<PlayerIcon name={player.playing ? "pause" : "play"} />
				</button>
				<button type="button" class="control" aria-label="下一首" onclick={() => skip(1)}>
					<PlayerIcon name="next" />
				</button>
			</div>
			<VolumeControl />
			{#if player.notice}
				<p class="now-notice" role="status">{player.notice}</p>
			{/if}
		</div>

		<div
			class="lyrics"
			bind:this={box}
			onwheel={hold}
			ontouchmove={hold}
			onpointerdown={hold}
		>
			<div class="lyrics-inner">
				{#each lyrics as line, index (index)}
					<p
						class="lyric"
						class:active={line.time === lyricTime}
						class:gap={line.text === ""}
						data-line={index}
					>
						{line.text || "\u00a0"}
					</p>
				{:else}
					<p class="lyric lyric-hint">
						{song ? (song.lyrics ? "歌词加载中…" : "这首歌没有歌词") : "歌词会显示在这里"}
					</p>
				{/each}
			</div>
		</div>
	</div>

	<ol class="songs" aria-label="歌曲列表">
		{#each songs as item, index (item.server + item.id)}
			<li data-reveal>
				<button
					type="button"
					class="song"
					class:active={active === item.id}
					onclick={() => play(songs, index, api)}
				>
					<span class="song-index" aria-hidden="true">
						{#if active === item.id}
							<span class="bars"><i></i><i></i><i></i></span>
						{:else}
							{index + 1}
						{/if}
					</span>
					{#if item.cover}
						<img class="song-cover" src={url(item.cover)} alt="" loading="lazy" decoding="async" />
					{:else}
						<span class="song-cover song-cover-empty" aria-hidden="true"></span>
					{/if}
					<span class="song-text">
						<span class="song-title">{item.title}</span>
						<span class="song-artist">{item.artist}</span>
					</span>
					<span class="song-album">{item.album}</span>
				</button>
			</li>
		{/each}
	</ol>
</section>

<style>
	/* Colours come from Fuwari's theme variables, so the page follows light/dark mode
	   and the visitor's theme colour, like the bangumi page does. */
	.music {
		--text: var(--btn-content);
		--muted: color-mix(in oklab, var(--btn-content) 62%, transparent);
		color: var(--text);
	}

	.music-header {
		margin-bottom: 1.9rem;
	}

	.music-header h1 {
		margin: 0;
		color: var(--text);
		font-size: clamp(2rem, 5vw, 3rem);
		font-weight: 750;
		letter-spacing: -0.045em;
		line-height: 1.1;
	}

	.music-kicker {
		margin: 0 0 0.45rem;
		color: var(--primary);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.13em;
	}

	.music-sub {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		margin: 0.7rem 0 0;
		color: var(--muted);
		font-size: 0.86rem;
	}

	.music-sub a {
		color: var(--text);
		font-weight: 600;
		text-decoration: none;
		transition: color 160ms ease;
	}

	.music-sub a:hover {
		color: var(--primary);
	}

	/* What is playing: the song on the left, its lyrics on the right. */
	.now {
		--lyrics-height: 16rem;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1.25rem;
		margin-bottom: 1.9rem;
		padding: 1.25rem;
		border: 1px solid var(--line-divider);
		border-radius: var(--radius-large);
		background: var(--btn-regular-bg);
	}

	@media (min-width: 768px) {
		.now {
			--lyrics-height: 23rem;
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			gap: 2rem;
			padding: 1.75rem;
		}
	}

	.now-main {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-width: 0;
		text-align: center;
	}

	.now-cover {
		width: min(100%, 13rem);
		aspect-ratio: 1;
		overflow: hidden;
		border-radius: 1rem;
		background:
			radial-gradient(circle at 30% 30%, var(--primary), transparent 70%),
			var(--card-bg);
		box-shadow: 0 18px 40px rgb(20 30 27 / 12%);
	}

	:global(.dark) .now-cover {
		box-shadow: none;
	}

	.now-cover img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.now-title {
		width: 100%;
		margin: 1.25rem 0 0.15rem;
		overflow: hidden;
		font-size: 1.15rem;
		font-weight: 700;
		line-height: 1.4;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.now-artist {
		width: 100%;
		margin: 0;
		overflow: hidden;
		color: var(--muted);
		font-size: 0.86rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* The filled part is a background sized by --fill, so it needs no extra element. */
	.seek {
		width: 100%;
		margin: 1.15rem 0 0.3rem;
		padding: 0;
		appearance: none;
		height: 0.3rem;
		border-radius: 999px;
		background:
			linear-gradient(var(--primary), var(--primary)) 0 / var(--fill, 0%) 100% no-repeat,
			var(--btn-regular-bg-active);
		cursor: pointer;
	}

	.seek:disabled {
		opacity: 0.5;
		cursor: default;
	}

	.seek::-webkit-slider-thumb {
		appearance: none;
		width: 0.9rem;
		height: 0.9rem;
		border: 0;
		border-radius: 50%;
		background: var(--primary);
		box-shadow: 0 0 0 0.25rem color-mix(in oklab, var(--primary) 22%, transparent);
		transition: transform 160ms var(--ease-out-quint);
	}

	.seek::-moz-range-thumb {
		width: 0.9rem;
		height: 0.9rem;
		border: 0;
		border-radius: 50%;
		background: var(--primary);
		box-shadow: 0 0 0 0.25rem color-mix(in oklab, var(--primary) 22%, transparent);
	}

	.seek:hover::-webkit-slider-thumb {
		transform: scale(1.15);
	}

	.now-time {
		display: flex;
		justify-content: space-between;
		width: 100%;
		color: var(--muted);
		font-size: 0.74rem;
		font-variant-numeric: tabular-nums;
	}

	.now-controls {
		display: flex;
		gap: 0.6rem;
		margin-top: 0.6rem;
	}

	.control {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		border-radius: 999px;
		color: var(--text);
		font-size: 1.15rem;
		cursor: pointer;
		transition:
			background-color 160ms ease,
			color 160ms ease,
			transform 160ms var(--ease-out-quint);
	}

	.control:hover {
		background: var(--btn-regular-bg-hover);
		color: var(--primary);
	}

	.control:active {
		transform: scale(0.92);
	}

	.control-main {
		width: 3.4rem;
		height: 3.4rem;
		background: var(--primary);
		color: var(--deep-text);
		font-size: 1.5rem;
	}

	.control-main:hover {
		background: var(--primary);
		color: var(--deep-text);
		opacity: 0.9;
	}

	.now-notice {
		width: 100%;
		margin: 0.8rem 0 0;
		color: var(--muted);
		font-size: 0.8rem;
		line-height: 1.5;
	}

	/* A window onto the lyrics. The top and the bottom fade out, and the line being sung
	   is scrolled to the middle from the script. */
	.lyrics {
		position: relative;
		height: var(--lyrics-height);
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: none;
		-webkit-mask-image: linear-gradient(to bottom, transparent, black 18%, black 82%, transparent);
		mask-image: linear-gradient(to bottom, transparent, black 18%, black 82%, transparent);
	}

	.lyrics::-webkit-scrollbar {
		display: none;
	}

	/* Room above the first line and below the last, so that they can be centred too. */
	.lyrics-inner {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: calc(var(--lyrics-height) / 2 - 1.2em) 1rem;
		text-align: center;
	}

	.lyric {
		margin: 0;
		padding: 0.12rem 0.5rem;
		max-width: 100%;
		color: var(--muted);
		font-size: 1rem;
		line-height: 1.7;
		overflow-wrap: anywhere;
		transition:
			color 260ms ease,
			transform 260ms var(--ease-out-quint);
	}

	.lyric.active {
		color: var(--text);
		font-weight: 700;
		transform: scale(1.06);
	}

	.lyric.gap {
		height: 0.7em;
		padding: 0;
	}

	.lyric-hint {
		color: var(--muted);
		font-size: 0.86rem;
	}

	.songs {
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--line-divider);
		list-style: none;
	}

	.song {
		display: grid;
		grid-template-columns: 1.8rem 2.75rem minmax(0, 1fr) minmax(0, 24%);
		align-items: center;
		gap: 0.85rem;
		width: 100%;
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid var(--line-divider);
		border-radius: 0.75rem;
		color: var(--text);
		text-align: left;
		cursor: pointer;
		transition: background-color 160ms ease;
	}

	.song:hover {
		background: var(--btn-regular-bg);
	}

	.song.active {
		background: color-mix(in oklab, var(--primary) 9%, transparent);
	}

	.song-index {
		color: var(--muted);
		font-size: 0.82rem;
		font-variant-numeric: tabular-nums;
		text-align: center;
	}

	/* Three bars in place of the number, moving while the song plays. */
	.bars {
		display: inline-flex;
		align-items: flex-end;
		justify-content: center;
		gap: 2px;
		height: 0.85rem;
	}

	.bars i {
		width: 3px;
		height: 100%;
		border-radius: 2px;
		background: var(--primary);
		transform-origin: bottom;
		animation: music-bar 820ms ease-in-out infinite alternate;
	}

	.bars i:nth-child(2) {
		animation-delay: -270ms;
	}

	.bars i:nth-child(3) {
		animation-delay: -540ms;
	}

	.now:not(.playing) ~ .songs .bars i {
		animation-play-state: paused;
		transform: scaleY(0.4);
	}

	@keyframes music-bar {
		from {
			transform: scaleY(0.3);
		}

		to {
			transform: scaleY(1);
		}
	}

	.song-cover {
		width: 2.75rem;
		height: 2.75rem;
		border-radius: 0.55rem;
		object-fit: cover;
		background: var(--btn-regular-bg);
	}

	.song-cover-empty {
		display: block;
	}

	.song-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.song-title,
	.song-artist,
	.song-album {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.song-title {
		font-size: 0.95rem;
		font-weight: 600;
		line-height: 1.5;
		transition: color 160ms ease;
	}

	.song.active .song-title {
		color: var(--primary);
	}

	.song-artist,
	.song-album {
		color: var(--muted);
		font-size: 0.78rem;
		line-height: 1.5;
	}

	@media (max-width: 639px) {
		.song {
			grid-template-columns: 1.5rem 2.4rem minmax(0, 1fr);
			gap: 0.65rem;
		}

		.song-album {
			display: none;
		}

		.song-cover {
			width: 2.4rem;
			height: 2.4rem;
		}
	}
</style>

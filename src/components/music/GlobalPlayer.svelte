<script lang="ts">
import PlayerIcon from "@components/music/PlayerIcon.svelte";
import VolumeControl from "@components/music/VolumeControl.svelte";
import {
	attachAudio,
	current,
	finish,
	formatTime,
	player,
	reportFailure,
	reportPlaying,
	skip,
	toggle,
} from "@utils/player.svelte.ts";
import { url } from "@utils/url-utils";
import { onMount } from "svelte";

// This component takes no props. Declaring an open props type on purpose, see LightDarkSwitch.svelte.
let _props: Record<string, unknown> = $props();

let element: HTMLAudioElement | undefined = $state();
let stallTimer: ReturnType<typeof setTimeout> | undefined;

// How long a song may take to deliver its first bytes. The API that resolves the
// address can hang, and an element that is waiting says nothing.
const LOAD_TIMEOUT = 25_000;

const song = $derived(current());
const progress = $derived(
	player.duration > 0 ? Math.min(player.time / player.duration, 1) : 0,
);

$effect(() => {
	attachAudio(element);
});

// The notice stays for a few seconds, then the artist's name is back.
$effect(() => {
	if (!player.notice) {
		return;
	}
	const timer = setTimeout(() => {
		player.notice = "";
	}, 6000);
	return () => clearTimeout(timer);
});

// What the system's media keys and lock screen show.
$effect(() => {
	const chosen = song;
	if (!chosen || !("mediaSession" in navigator)) {
		return;
	}
	navigator.mediaSession.metadata = new MediaMetadata({
		title: chosen.title,
		artist: chosen.artist,
		album: chosen.album,
		...(chosen.cover
			? { artwork: [{ src: url(chosen.cover), type: "image/webp" }] }
			: {}),
	});
});

onMount(() => {
	if (!("mediaSession" in navigator)) {
		return;
	}
	const session = navigator.mediaSession;
	session.setActionHandler("play", toggle);
	session.setActionHandler("pause", toggle);
	session.setActionHandler("previoustrack", () => skip(-1));
	session.setActionHandler("nexttrack", () => skip(1));
});

function arm() {
	clearTimeout(stallTimer);
	stallTimer = setTimeout(reportFailure, LOAD_TIMEOUT);
}

function disarm() {
	clearTimeout(stallTimer);
}
</script>

{#if song && !player.pageOpen}
	<aside class="music-mini" aria-label="正在播放">
		<a class="mini-cover" href={url("/music/")} aria-label="回到歌单">
			{#if song.cover}
				<img src={url(song.cover)} alt="" />
			{/if}
		</a>
		<div class="mini-text">
			<span class="mini-title">{song.title}</span>
			<span class="mini-artist">{player.notice || song.artist}</span>
		</div>
		<div class="mini-controls">
			<button type="button" aria-label="上一首" onclick={() => skip(-1)}>
				<PlayerIcon name="prev" />
			</button>
			<button type="button" aria-label={player.playing ? "暂停" : "播放"} onclick={toggle}>
				<PlayerIcon name={player.playing ? "pause" : "play"} />
			</button>
			<button type="button" aria-label="下一首" onclick={() => skip(1)}>
				<PlayerIcon name="next" />
			</button>
		</div>
		<div class="mini-volume"><VolumeControl /></div>
		<span class="mini-bar" style:transform={`scaleX(${progress})`}></span>
	</aside>
{/if}

<!-- svelte-ignore a11y_media_has_caption -->
<audio
	bind:this={element}
	preload="none"
	onloadstart={arm}
	onloadeddata={disarm}
	onplaying={() => {
		disarm();
		reportPlaying();
	}}
	onplay={() => {
		player.playing = true;
		if (element && element.readyState < 2) {
			arm();
		}
	}}
	onpause={() => {
		player.playing = false;
		disarm();
	}}
	ontimeupdate={() => {
		player.time = element?.currentTime ?? 0;
	}}
	ondurationchange={() => {
		player.duration =
			element && Number.isFinite(element.duration) ? element.duration : 0;
	}}
	onended={finish}
	onerror={() => {
		disarm();
		reportFailure();
	}}
/>

<style>
	/* Colours come from Fuwari's theme variables, so the player follows light/dark mode
	   and the visitor's theme colour. */
	.music-mini {
		position: fixed;
		right: 1rem;
		bottom: 1rem;
		z-index: 40;
		display: flex;
		align-items: center;
		gap: 0.1rem 0.75rem;
		flex-wrap: wrap;
		width: min(21rem, calc(100vw - 2rem));
		padding: 0.5rem 0.6rem 0.5rem 0.5rem;
		overflow: hidden;
		border: 1px solid var(--line-divider);
		border-radius: 1.25rem;
		background: var(--float-panel-bg);
		box-shadow: 0 12px 32px rgb(20 30 27 / 14%);
		animation: mini-in 320ms var(--ease-out-quint) both;
	}

	:global(.dark) .music-mini {
		box-shadow: 0 12px 32px rgb(0 0 0 / 40%);
	}

	@keyframes mini-in {
		from {
			opacity: 0;
			translate: 0 1rem;
		}
	}

	.mini-cover {
		flex: none;
		display: block;
		width: 2.75rem;
		height: 2.75rem;
		overflow: hidden;
		border-radius: 0.75rem;
		background: var(--btn-regular-bg);
	}

	.mini-cover img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.mini-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.mini-title,
	.mini-artist {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.mini-title {
		color: var(--btn-content);
		font-size: 0.86rem;
		font-weight: 600;
		line-height: 1.4;
	}

	.mini-artist {
		color: color-mix(in oklab, var(--btn-content) 62%, transparent);
		font-size: 0.76rem;
		line-height: 1.4;
	}

	.mini-controls {
		display: flex;
		flex: none;
	}

	.mini-controls button {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 999px;
		color: var(--btn-content);
		font-size: 1.1rem;
		cursor: pointer;
		transition:
			background-color 160ms ease,
			color 160ms ease,
			transform 160ms var(--ease-out-quint);
	}

	.mini-controls button:hover {
		background: var(--btn-plain-bg-hover);
		color: var(--primary);
	}

	.mini-controls button:active {
		transform: scale(0.9);
	}

	.mini-controls button:nth-child(2) {
		background: var(--primary);
		color: var(--deep-text);
	}

	.mini-controls button:nth-child(2):hover {
		color: var(--deep-text);
		opacity: 0.9;
	}

	.mini-volume {
		flex: 0 0 100%;
	}

	.mini-bar {
		position: absolute;
		bottom: 0;
		left: 0;
		width: 100%;
		height: 2px;
		transform-origin: 0 50%;
		background: var(--primary);
		transition: transform 400ms linear;
	}

	/* The player is fixed, so it covers whatever ends the page. The footer gets room
	   instead of the body: the body's padding is lost to the custom scrollbar. */
	:global(body:has(.music-mini)) :global(#main-grid .footer) {
		padding-bottom: 5rem;
	}

	@media (max-width: 767px) {
		.music-mini {
			right: 0.5rem;
			bottom: 0.5rem;
			left: 0.5rem;
			width: auto;
		}

		:global(body:has(.music-mini)) :global(#main-grid .footer) {
			padding-bottom: 6rem;
		}
	}
</style>

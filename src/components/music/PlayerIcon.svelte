<script lang="ts">
// Drawn here rather than taken from Iconify like the rest of the site: the controls
// must not wait for a icon service to answer. The size follows the font size.
let { name }: { name: "play" | "pause" | "prev" | "next" } = $props();
</script>

<svg
	class="player-icon"
	viewBox="0 0 24 24"
	fill="currentColor"
	aria-hidden="true"
>
	{#if name === "play"}
		<path d="M8 5.5v13l11-6.5z" />
	{:else if name === "pause"}
		<path d="M7 5h4v14H7zM13 5h4v14h-4z" />
	{:else if name === "next"}
		<path d="M6 5.5v13l9-6.5zM16.5 5H19v14h-2.5z" />
	{:else}
		<path d="M18 5.5v13l-9-6.5zM5 5h2.5v14H5z" />
	{/if}
</svg>

<style>
	.player-icon {
		display: block;
		width: 1em;
		height: 1em;
	}
</style>

<script lang="ts">
import { player, setVolume } from "@utils/player.svelte.ts";

const percent = $derived(Math.round(player.volume * 100));
</script>

{#if player.volumeSupported}
	<label class="volume">
		<span>音量</span>
		<input
			type="range"
			min="0"
			max="100"
			step="1"
			value={percent}
			aria-valuetext={`${percent}%`}
			oninput={(event) => setVolume(event.currentTarget.valueAsNumber / 100)}
		/>
		<span class="percent" aria-hidden="true">{percent}%</span>
	</label>
{:else}
	<p class="volume">请用设备的音量键调节</p>
{/if}

<style>
	.volume {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2rem;
		margin: 0.15rem auto 0;
		width: min(100%, 13rem);
		color: var(--btn-content);
		font-size: 0.8rem;
	}

	input {
		flex: 1;
		min-width: 0;
		height: 1.75rem;
		accent-color: var(--primary);
		cursor: pointer;
	}

	.percent {
		min-width: 3ch;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
</style>

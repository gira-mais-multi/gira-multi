<script lang="ts">
	// Gira+ Multi: the trip screen's rotate button, above the location button, once the trip's landscape is held
	// ($lib/trip-orientation). Same look as Gira+'s round map buttons. One hook in +page.svelte.
	import { heldOrientation, rotateHeld } from '$lib/trip-orientation';
	import { t } from '$lib/translations';
	import IconDeviceMobileRotated from '@tabler/icons-svelte/icons/device-mobile-rotated';
	import { fade } from 'svelte/transition';
</script>

{#if $heldOrientation}
	<button transition:fade={{ duration: 150 }} onclick={rotateHeld} aria-label={$t('multi_trip_rotate')}
		class="bg-background dark:bg-background-secondary p-2 rounded-full flex items-center justify-center w-12 h-12 text-label active:bg-background-secondary dark:active:bg-background-tertiary transition-colors"
		style:box-shadow="0px 0px 20px 0px var(--color-shadow)">
		<IconDeviceMobileRotated size={28} stroke={2} />
	</button>
{/if}
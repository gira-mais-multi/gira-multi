<script lang="ts">
	// Gira+ Multi: "Hold the map to go there", for a moment under the search bar after a tap that did nothing
	// ($lib/map-hint). Same look as the favourites' "saved" notice; mounted from FavouritesHost.svelte.
	import { favouriteNotice, searchOpen } from '$lib/favourites';
	import { holdHint } from '$lib/map-hint';
	import { t } from '$lib/translations';
	import IconHandFinger from '@tabler/icons-svelte/icons/hand-finger';
	import { fly } from 'svelte/transition';

	let { top }: { top: number } = $props();

	// The search list and the "saved" notice take the same spot
	$effect(() => {
		if ($searchOpen || $favouriteNotice) holdHint.set(false);
	});
</script>

{#if $holdHint}
	<div class="fixed z-[24] left-1/2 -translate-x-1/2 max-w-[85vw] pointer-events-none" style:top="{top}px">
		<div transition:fly={{ y: -12, duration: 200 }} role="status" class="flex items-center gap-2 w-max max-w-full font-bold text-sm text-info bg-background dark:bg-background-secondary rounded-2xl py-2.5 px-3"
			style:box-shadow="0px 0px 20px 0px var(--color-shadow)">
			<IconHandFinger class="text-primary shrink-0" size={20} stroke={2} />
			<span>{$t('multi_map_hold_hint')}</span>
		</div>
	</div>
{/if}
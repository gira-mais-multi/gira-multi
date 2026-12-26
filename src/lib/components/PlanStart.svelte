<script lang="ts">
	// Gira+ Multi: the two starts that aren't a place to search for, at the top of the list while choosing where the
	// route starts: the rider's own position, and a spot tapped on the map. Rows as Gira+'s recent searches.
	import { dismissSearchBar } from '$lib/components/SearchBar.svelte';
	import { chooseStartOnMap, startFromHere } from '$lib/plan';
	import { t } from '$lib/translations';
	import IconCurrentLocation from '@tabler/icons-svelte/icons/current-location';
	import IconMap2 from '@tabler/icons-svelte/icons/map-2';

	const options = [
		{ Icon: IconCurrentLocation, text: 'multi_plan_here', choose: startFromHere },
		{ Icon: IconMap2, text: 'multi_plan_on_map', choose: chooseStartOnMap },
	] as const;
</script>

{#each options as { Icon, text, choose } (text)}
	<button class="flex items-center gap-3 w-full px-4 py-2 text-left" onclick={() => { choose(); dismissSearchBar(); }}>
		<Icon class="text-primary shrink-0" size={20} stroke={2} />
		<span class="text-info font-semibold text-sm truncate">{$t(text)}</span>
	</button>
{/each}
<div class="mx-4 mt-1.5 mb-2 border-t border-background-tertiary"></div>
<script lang="ts">
	// Gira+ Multi: the "From…" button at the end of Gira+'s times line under the search bar. It starts choosing where
	// the route starts (Plan mode); once a start is chosen, the "From" line above the bar (PlanFrom.svelte) takes over.
	// One hook line in SearchBar.svelte. Routes with a ride fill the line with their legs, so there it's the icon alone.
	import { focusSearchBar } from '$lib/components/SearchBar.svelte';
	import { chooseStart, planFrom } from '$lib/plan';
	import { currentRoute } from '$lib/routing';
	import { t } from '$lib/translations';
	import IconRoute from '@tabler/icons-svelte/icons/route';

	// The last route's, as the times line keeps showing it while it folds away after the route is cleared
	let legs = $state($currentRoute?.legs.length ?? 1);
	$effect(() => {
		if ($currentRoute) legs = $currentRoute.legs.length;
	});
	const compact = $derived(legs > 1);

	function start() {
		chooseStart();
		focusSearchBar('');
	}
</script>

{#if !$planFrom}
	<button class="ml-auto -mr-2 shrink-0 flex items-center gap-1 h-7 rounded-full bg-background-tertiary text-xs font-semibold text-info {compact ? 'px-2' : 'pl-2 pr-2.5'}" onclick={start}
		aria-label={$t('multi_plan_from_button')}>
		<IconRoute class="text-primary shrink-0" size={15} stroke={2.2} />
		{#if !compact}{$t('multi_plan_from_button')}{/if}
	</button>
{/if}
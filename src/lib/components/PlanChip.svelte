<script lang="ts">
	// Gira+ Multi: the "From…" button at the end of Gira+'s times line under the search bar. It starts choosing where
	// the route starts (Plan mode); once a start is chosen, the "From" line above the bar (PlanFrom.svelte) takes over.
	// One hook line in SearchBar.svelte.
	import { focusSearchBar } from '$lib/components/SearchBar.svelte';
	import { chooseStart, planFrom } from '$lib/plan';
	import { t } from '$lib/translations';
	import IconRoute from '@tabler/icons-svelte/icons/route';

	function start() {
		chooseStart();
		focusSearchBar('');
	}
</script>

{#if !$planFrom}
	<button class="ml-auto -mr-2 shrink-0 flex items-center gap-1 h-7 pl-2 pr-2.5 rounded-full bg-background-tertiary text-xs font-semibold text-info" onclick={start}>
		<IconRoute class="text-primary shrink-0" size={15} stroke={2.2} />
		{$t('multi_plan_from_button')}
	</button>
{/if}
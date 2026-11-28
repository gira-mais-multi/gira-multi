<script lang="ts">
	// Gira+ Multi: Plan mode's "From" line, on top of Gira+'s search pill while a start other than the phone's position
	// is chosen, so the bar reads From / To: the start (tap it to choose another), the time the stations' bikes and
	// free docks were read (live counts, not a forecast), and an X back to the phone's position. It hangs behind the
	// pill the way Gira+'s times strip hangs below it, so the two read as one card. One hook line in SearchBar.svelte.
	import { focusSearchBar } from '$lib/components/SearchBar.svelte';
	import { pick } from '$lib/favourites';
	import type { SearchHistoryEntry } from '$lib/search-history';
	import { chooseStart, endPlan, planFrom } from '$lib/plan';
	import { currentRoute, routeDestination } from '$lib/routing';
	import { t } from '$lib/translations';
	import { currentTrip } from '$lib/trip';
	import IconCircleDot from '@tabler/icons-svelte/icons/circle-dot';
	import IconX from '@tabler/icons-svelte/icons/x';
	import { slide } from 'svelte/transition';

	const shown = $derived($planFrom !== null && $currentTrip === null && $pick === null);
	const readAt = $derived($routeDestination && $currentRoute ? new Date($currentRoute.computedAt) : null);
	const pad = (value: number) => String(value).padStart(2, '0');

	function change() {
		chooseStart();
		focusSearchBar('');
	}

	// The search opens empty for the start (it shows the destination's name otherwise), and gets the name back if the
	// choosing is cancelled; a chosen start re-plans the destination, which puts the name back by itself
	/** The start when choosing began, to tell a cancelled choice (nothing changed) from a chosen one. */
	let startBefore: SearchHistoryEntry | null | undefined;
	$effect(() => {
		const choosing = $pick?.kind === 'from';
		const from = $planFrom;
		if (choosing && startBefore === undefined) startBefore = from;
		if (!choosing && startBefore !== undefined) {
			if (from === startBefore) focusSearchBar($routeDestination?.name ?? '', false);
			startBefore = undefined;
		}
	});
</script>

{#if shown && $planFrom}
	<div transition:slide={{ duration: 200 }} class="pointer-events-auto relative -mb-6 rounded-t-[24px] bg-background dark:bg-background-secondary"
		style:box-shadow="0px 0px 20px 0px var(--color-shadow)">
		<div class="flex items-center gap-2 min-h-12 pl-4 pr-1 pt-1 pb-7">
			<IconCircleDot class="text-primary shrink-0" size={20} stroke={2.2} />
			<button class="min-w-0 grow text-left leading-tight py-1" onclick={change} aria-label={$t('multi_plan_from', { name: $planFrom.name })}>
				<div class="font-medium text-info truncate">{$planFrom.name}</div>
				{#if readAt}
					<div class="text-xs font-medium text-label truncate">{$t('multi_plan_live', { time: `${pad(readAt.getHours())}:${pad(readAt.getMinutes())}` })}</div>
				{/if}
			</button>
			<button class="shrink-0 flex items-center justify-center w-11 h-11 text-label" onclick={endPlan} aria-label={$t('multi_plan_back')}>
				<IconX size={20} stroke={2} />
			</button>
		</div>
	</div>
{/if}
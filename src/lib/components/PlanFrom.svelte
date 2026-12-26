<script lang="ts">
	// Gira+ Multi: where the route starts, as a line on top of Gira+'s search pill whenever a route shows outside a trip,
	// so the bar reads start / destination like any maps app. Tapping it chooses another start: the pill then moves up
	// to take the start, with the destination under it (FavouritePickLine.svelte). While the start is being chosen on
	// the map, the line says how. It hangs behind the pill the way Gira+'s times strip hangs below it, so they read as
	// one card. One hook line in SearchBar.svelte.
	import { focusSearchBar } from '$lib/components/SearchBar.svelte';
	import { cancelPick, pick } from '$lib/favourites';
	import { chooseStart, PLAN_LINE_PX, planFrom, planLine } from '$lib/plan';
	import { t } from '$lib/translations';
	import IconChevronDown from '@tabler/icons-svelte/icons/chevron-down';
	import IconCircleDot from '@tabler/icons-svelte/icons/circle-dot';
	import IconMapPin from '@tabler/icons-svelte/icons/map-pin';
	import IconX from '@tabler/icons-svelte/icons/x';
	import { slide } from 'svelte/transition';

	const BEHIND_PILL_PX = 24;
	const onMap = $derived($pick?.kind === 'from');

	function change() {
		chooseStart();
		focusSearchBar('');
	}
</script>

{#if $planLine}
	<div transition:slide={{ duration: 200 }} class="pointer-events-auto rounded-t-[24px] bg-background-secondary dark:bg-background"
		style:margin-bottom="{-BEHIND_PILL_PX}px" style:box-shadow="0px 0px 20px 0px var(--color-shadow)">
		<div class="flex items-center" style:height="{PLAN_LINE_PX + BEHIND_PILL_PX}px" style:padding-bottom="{BEHIND_PILL_PX}px">
			{#if onMap}
				<div class="flex items-center gap-2 min-w-0 grow pl-4" role="status">
					<IconMapPin class="text-primary shrink-0" size={20} stroke={2.2} />
					<span class="truncate font-medium text-primary">{$t('multi_plan_tap_map')}</span>
				</div>
				<button class="shrink-0 h-full px-4 text-label" onclick={cancelPick} aria-label={$t('cancel_button')}>
					<IconX size={20} stroke={2} />
				</button>
			{:else}
				<!-- mousedown keeps an open search focused, or its closing would end the choice just started -->
				<button class="flex items-center gap-2 w-full h-full px-4 text-left" onmousedown={e => e.preventDefault()} onclick={change} aria-label={$t('multi_plan_from', { name: $planFrom?.name ?? $t('multi_plan_here') })}>
					{#if $planFrom}
						<IconCircleDot class="text-primary shrink-0" size={20} stroke={2.2} />
					{:else}
						<!-- the rider's own marker on the map -->
						<span class="flex items-center justify-center w-5 h-5 shrink-0"><span class="w-3 h-3 rounded-full bg-primary ring-2 ring-white"></span></span>
					{/if}
					<span class="min-w-0 grow truncate font-medium text-info">{$planFrom?.name ?? $t('multi_plan_here')}</span>
					<IconChevronDown class="text-label shrink-0" size={20} stroke={2} />
				</button>
			{/if}
		</div>
	</div>
{/if}
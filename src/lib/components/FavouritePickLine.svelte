<script lang="ts">
	// Gira+ Multi: the line at the top of the search list while picking a place for a favourite ("Choosing Home ·
	// Cancel"), above the recent searches and the results alike. While choosing a route's start, the pill has taken the
	// start's place, so the line is the destination under it; tapping it changes the destination instead.
	import { focusSearchBar } from '$lib/components/SearchBar.svelte';
	import { SLOT_ICONS } from '$lib/components/FavouriteIcon.svelte';
	import { favouriteLabel, pick } from '$lib/favourites';
	import { routeDestination } from '$lib/routing';
	import { t } from '$lib/translations';
	import IconPlus from '@tabler/icons-svelte/icons/plus';
	import IconReplace from '@tabler/icons-svelte/icons/replace';
	import IconMapPin from '@tabler/icons-svelte/icons/map-pin';

	const Icon = $derived(!$pick ? null : $pick.kind === 'add' ? IconPlus : $pick.kind === 'move' ? IconReplace : $pick.kind === 'from' ? IconMapPin : SLOT_ICONS[$pick.kind]);
	const text = $derived.by(() => {
		if (!$pick) return '';
		if ($pick.kind === 'add') return $t('multi_fav_picking_add');
		if ($pick.kind === 'move') return $t('multi_fav_replace_placeholder', { name: $favouriteLabel($pick.favourite) });
		return $t('multi_fav_picking', { name: $t($pick.kind === 'home' ? 'multi_fav_home' : 'multi_fav_work') });
	});

	/** Back to the ordinary search, open and empty if there's a destination to change. */
	function cancel() {
		pick.set(null);
		if ($routeDestination) focusSearchBar('');
	}
	const keepFocus = (event: MouseEvent) => event.preventDefault(); // so the list stays open
</script>

{#if $pick?.kind === 'from' && Icon}
	<div class="px-4 pb-2 mb-1.5">
		<button class="flex items-center gap-2 w-full h-10 -mt-1 border-b border-background-tertiary text-left" onmousedown={keepFocus} onclick={cancel}
			aria-label={$t('multi_plan_to', { name: $routeDestination?.name ?? $t('selected_location') })}>
			<Icon class="text-primary shrink-0" size={20} stroke={2.2} />
			<span class="min-w-0 truncate font-medium text-info">{$routeDestination?.name ?? $t('selected_location')}</span>
		</button>
	</div>
{:else if $pick && Icon}
	<div class="flex items-center gap-2 mx-4 mb-1.5 pb-2 border-b border-background-tertiary text-xs font-semibold text-info">
		<Icon class="text-primary shrink-0" size={16} stroke={2} />
		<span class="truncate">{text}</span>
		<button class="ml-auto -mr-2 -my-3 px-2 py-3 font-bold text-label" onmousedown={keepFocus} onclick={cancel}>{$t('cancel_button')}</button>
	</div>
{/if}
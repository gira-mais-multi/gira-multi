<script lang="ts">
	// Gira+ Multi: pick another saved account, either to switch to it or to retry an unlock this account was refused
	import { userCredentials } from '$lib/account';
	import { cantRide, labelKey, refreshAccountLabels, stopAccountLabels } from '$lib/account-labels';
	import { knownSnapshots } from '$lib/account-snapshot';
	import { mainAccount, otherAccounts, sameEmail, savedAccounts, switchAccount, switchingTo, tripInProgress, type AccountPickerRequest } from '$lib/accounts';
	import AccountLabels from '$lib/components/AccountLabels.svelte';
	import MainCaption from '$lib/components/MainCaption.svelte';
	import { dialogOpen } from '$lib/dialog-back';
	import { onMount } from 'svelte';
	import { t } from '$lib/translations';
	import { currentTrip, refreshTripStatus } from '$lib/trip';
	import { IconLoader2 } from '@tabler/icons-svelte';
	import IconAlertTriangle from '@tabler/icons-svelte/icons/alert-triangle';
	import IconUserCircle from '@tabler/icons-svelte/icons/user-circle';
	import IconX from '@tabler/icons-svelte/icons/x';

	let { request, dismiss }: { request: AccountPickerRequest, dismiss: () => void } = $props();

	const titles = {
		'switch': 'multi_switch_title',
		'active-trip': 'multi_active_trip_title',
		'ghost-trip': 'multi_ghost_trip_title',
	} as const;

	const accounts = $derived(otherAccounts($savedAccounts, $userCredentials?.email ?? null));
	const warnAboutTrip = $derived(request.reason === 'switch' && $currentTrip !== null && tripInProgress());
	let error = $state('');

	onMount(() => {
		void refreshAccountLabels();
		return stopAccountLabels;
	});

	async function choose(email: string) {
		stopAccountLabels();
		error = '';
		// Cancelled (Cancel, the X, a tap outside or back) before the switch went through: no switch, and no unlock after it
		const mine = dismiss;
		// Leaving a trip is what this popup is for
		const result = await switchAccount(email, { wanted: () => dialogOpen(mine), mayLeave: () => true });
		if (result === 'cancelled') return;
		if (result === 'ok') {
			dismiss();
			// Refused too: this account may have a trip of its own running
			if (await request.retry?.() === false) void refreshTripStatus('account-picker-retry');
		} else {
			error = result === 'invalid-credentials' ? $t('multi_switch_invalid_credentials', { email }) : $t('multi_switch_failed');
		}
	}
</script>

<div class="w-[340px] max-w-md mx-auto p-6 bg-background rounded-2xl shadow-lg text-left flex flex-col gap-3">
	<div class="flex justify-between items-start gap-3">
		<h1 class="text-lg font-semibold text-info">{$t(titles[request.reason])}</h1>
		<IconX class="text-label hover:text-primary cursor-pointer shrink-0" size="24" stroke="1.5" onclick={dismiss} aria-label="Close dialog" />
	</div>
	{#if request.reason === 'active-trip'}
		<div class="text-sm text-label">{$t('multi_active_trip_message')}</div>
	{:else if request.reason === 'ghost-trip'}
		<div class="text-sm text-label">{$t('multi_ghost_trip_message')}</div>
	{/if}
	{#if warnAboutTrip}
		<div class="text-sm text-warning flex gap-2">
			<IconAlertTriangle size="20" stroke="2" class="shrink-0" />
			{$t('multi_trip_switch_warning')}
		</div>
	{/if}
	<div class="flex flex-col gap-2">
		{#each accounts as account (account.email)}
			<button class="flex items-center text-left gap-3 rounded-xl px-3 py-2 bg-background-secondary active:bg-background-tertiary transition-colors disabled:opacity-60" disabled={$switchingTo !== null} onclick={() => choose(account.email)}>
				{#if $switchingTo === account.email}
					<IconLoader2 class="animate-spin text-primary shrink-0" size={28} />
				{:else}
					<!-- Orange, as in the map menu, when the account can't start a trip -->
					<IconUserCircle class="{cantRide($knownSnapshots[labelKey(account.email)]?.snapshot) ? 'text-warning' : 'text-primary'} shrink-0" size={28} stroke={1.75} />
				{/if}
				<div class="min-w-0">
					{#if $mainAccount !== null && sameEmail($mainAccount, account.email)}
						<MainCaption />
					{/if}
					<div class="font-bold text-info truncate">{account.name}</div>
					{#if account.name !== account.email}
						<div class="text-xs font-semibold text-label truncate">{account.email}</div>
					{/if}
					<AccountLabels email={account.email} active={false} />
				</div>
			</button>
		{/each}
	</div>
	{#if error}
		<div class="text-sm text-red-500">{error}</div>
	{/if}
	<div class="flex justify-end gap-5 mt-1 font-bold">
		<button class="text-label" onclick={dismiss}>{$t(request.reason === 'ghost-trip' ? 'multi_not_now' : 'cancel_button')}</button>
	</div>
</div>
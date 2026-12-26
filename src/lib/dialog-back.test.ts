import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Snippet } from 'svelte';
import { closeOnBack, closeTopDialog, dialogOpen } from '$lib/dialog-back';
import { profileBack, registerProfileAccounts } from '$lib/profile-accounts';
import { dialogQueue, enqueueDialog } from '$lib/ui.svelte';

vi.mock('$lib/gira-api/api');

const popup = (() => {}) as unknown as Snippet<[dismiss: () => void]>;

describe('Android\'s back with a popup open', () => {
	afterEach(() => {
		dialogQueue.length = 0;
	});

	it('closes the popup on top, one per press, and is left to the page once there is none', () => {
		enqueueDialog(popup);
		enqueueDialog(popup);
		const { dismiss } = dialogQueue[0];
		expect(dialogOpen(dismiss)).toBe(true);
		expect(closeTopDialog()).toBe(true);
		expect(dialogOpen(dismiss)).toBe(false);
		expect(dialogQueue).toHaveLength(1);
		expect(closeTopDialog()).toBe(true);
		expect(closeTopDialog()).toBe(false);
	});

	it('closes the update popup, which has no place in the queue', () => {
		const close = vi.fn();
		const undo = closeOnBack(close);
		enqueueDialog(popup);
		expect(closeTopDialog()).toBe(true);
		expect(close).not.toHaveBeenCalled();
		expect(closeTopDialog()).toBe(true);
		expect(close).toHaveBeenCalledOnce();
		undo();
		expect(closeTopDialog()).toBe(false);
	});

	it('on the profile, closes the popup before the add-account screen', () => {
		const back = vi.fn(() => true);
		const unregister = registerProfileAccounts({ swipe: async () => false, signOut: () => {}, back });
		enqueueDialog(popup);
		expect(profileBack()).toBe(true);
		expect(back).not.toHaveBeenCalled();
		expect(profileBack()).toBe(true);
		expect(back).toHaveBeenCalledOnce();
		unregister();
		expect(profileBack()).toBe(false);
	});
});
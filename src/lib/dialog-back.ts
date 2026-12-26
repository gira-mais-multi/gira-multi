// Gira+ Multi: Android's back closes the popup on top, not what's behind it (Gira+'s Dialog leaves back alone). One
// hook in +page.svelte's back handler, one in Profile.svelte's (through profileBack), since both hear every press.
import { dialogQueue } from '$lib/ui.svelte';

let closeOwn: (() => void) | null = null;

/** Has back close a popup that isn't in Gira+'s queue (the update one). Returns a function that undoes it. */
export function closeOnBack(close: () => void) {
	closeOwn = close;
	return () => {
		if (closeOwn === close) closeOwn = null;
	};
}

/** Close the popup on top, as a tap outside it does; true when there was one, so a back press stops there. */
export function closeTopDialog(): boolean {
	const close = dialogQueue[0]?.dismiss ?? closeOwn;
	close?.();
	return close !== null;
}

/** Whether the popup with this `dismiss` is still up. False from the moment it's dismissed, before it has faded out. */
export const dialogOpen = (dismiss: () => void) => dialogQueue.some(dialog => dialog.dismiss === dismiss);
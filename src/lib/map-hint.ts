// Gira+ Multi: outside trips a tap on the empty map does nothing, since a destination takes a hold (map-pick.ts). The
// first few times, a short line says so (HoldHint.svelte); once the rider has held the map, never again.
import { get, writable } from 'svelte/store';

const KEY = 'multi/holdHint';
/** How many times the hint shows at most. */
export const HINT_TIMES = 3;
export const HINT_MS = 2500;

export const holdHint = writable(false);

function shown() {
	try {
		return Number(localStorage.getItem(KEY)) || 0;
	} catch {
		return HINT_TIMES; // can't be remembered, so it would never stop showing
	}
}
function remember(times: number) {
	try {
		localStorage.setItem(KEY, String(times));
	} catch {
		// private mode
	}
}

/** The empty map was tapped, as if to go there. */
export function tappedMap() {
	const times = shown();
	if (get(holdHint) || times >= HINT_TIMES) return;
	remember(times + 1);
	holdHint.set(true);
	setTimeout(() => holdHint.set(false), HINT_MS);
}

/** The map was held: the rider knows. */
export function heldMap() {
	holdHint.set(false);
	if (shown() < HINT_TIMES) remember(HINT_TIMES);
}
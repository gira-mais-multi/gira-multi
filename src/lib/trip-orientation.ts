// Gira+ Multi: keeps a trip's landscape screen. Gira+ lets Android decide the orientation during a trip, and with
// rotation locked Android puts the app back upright whenever another app (the camera) was opened in between; on a bike
// mount its rotate button is hard to bring up. So the first time a trip's screen turns to landscape, the app holds
// that orientation until the trip ends, and a rotate button on the trip screen (TripRotate.svelte) switches between
// landscape and portrait from then on (Android shows no rotate button of its own while an app holds its orientation).
// Gira+'s own upright lock takes over again when the trip ends.
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { get, writable } from 'svelte/store';
import { currentTrip } from './trip';

export type HeldOrientation = 'landscape-primary' | 'landscape-secondary' | 'portrait-primary' | 'portrait-secondary';

/** The orientation held during this trip, or null while Android still decides (before any landscape, or no trip). */
export const heldOrientation = writable<HeldOrientation | null>(null);

/** Back to this side of landscape (the way the phone sits on its mount) when switching from portrait. */
let lastLandscape: HeldOrientation = 'landscape-primary';

function currentOrientation(): string {
	return globalThis.screen?.orientation?.type ?? (globalThis.innerWidth > globalThis.innerHeight ? 'landscape-primary' : 'portrait-primary');
}

function hold(orientation: HeldOrientation) {
	heldOrientation.set(orientation);
	if (orientation.startsWith('landscape')) lastLandscape = orientation;
	if (Capacitor.getPlatform() === 'android') void ScreenOrientation.lock({ orientation }).catch(() => {});
}

/** During a trip, the first turn to landscape is held. */
export function orientationChanged() {
	if (get(currentTrip) === null || get(heldOrientation) !== null) return;
	const orientation = currentOrientation();
	if (orientation.startsWith('landscape')) hold(orientation as HeldOrientation);
}

/** The trip screen's rotate button: landscape to portrait and back, still held. */
export function rotateHeld() {
	const held = get(heldOrientation);
	if (held) hold(held.startsWith('landscape') ? 'portrait-primary' : lastLandscape);
}

globalThis.screen?.orientation?.addEventListener('change', orientationChanged);
// Gira+ unlocks the orientation as the trip screen opens; look once that's done (the app may already be sideways)
currentTrip.subscribe(trip => {
	if (trip === null) heldOrientation.set(null);
	else setTimeout(orientationChanged, 500);
});
// The hold is the activity's; set it again on coming back in case Android rebuilt the activity meanwhile
if (Capacitor.getPlatform() === 'android') {
	void App.addListener('resume', () => {
		const held = get(heldOrientation);
		if (held) void ScreenOrientation.lock({ orientation: held }).catch(() => {});
	}).catch(() => {});
}
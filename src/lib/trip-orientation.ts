// Gira+ Multi: keeps a trip's landscape screen. Gira+ lets Android decide the orientation during a trip, and with
// rotation locked Android puts the app back upright whenever another app (the camera) was opened in between; on a bike
// mount its rotate button is hard to bring up. So the first time a trip's screen turns to landscape, the app holds
// that orientation until the trip ends, and a rotate button on the trip screen (TripRotate.svelte) switches between
// landscape and portrait from then on (Android shows no rotate button of its own while an app holds its orientation).
// Gira+'s own upright lock takes over again when the trip ends. The hold is kept with the trip's code, so it comes back
// if Android rebuilds the app mid-trip (the camera can push it out of memory). Android only: the fork is Android-only.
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

const android = () => Capacitor.getPlatform() === 'android';
const SAVED_KEY = 'multi/tripOrientation';

type Saved = { code: string, held: HeldOrientation, lastLandscape: HeldOrientation };
/** The trip code the hold was last saved for, so a code that arrives later gets it saved once. */
let savedCode: string | null = null;
function saved(): Saved | null {
	try {
		return JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null');
	} catch {
		return null;
	}
}
function save(value: Saved | null) {
	savedCode = value?.code ?? null;
	try {
		if (value) localStorage.setItem(SAVED_KEY, JSON.stringify(value));
		else localStorage.removeItem(SAVED_KEY);
	} catch {
		// private mode: the hold just isn't kept across a rebuild
	}
}

function hold(orientation: HeldOrientation) {
	heldOrientation.set(orientation);
	if (orientation.startsWith('landscape')) lastLandscape = orientation;
	const code = get(currentTrip)?.code;
	if (code) save({ code, held: orientation, lastLandscape });
	void ScreenOrientation.lock({ orientation }).catch(() => {});
}

/** During a trip, the first turn to landscape is held. */
export function orientationChanged() {
	if (!android() || get(currentTrip) === null || get(heldOrientation) !== null) return;
	const orientation = currentOrientation();
	if (orientation.startsWith('landscape')) hold(orientation as HeldOrientation);
}

/** The trip screen's rotate button: landscape to portrait and back, still held. */
export function rotateHeld() {
	const held = get(heldOrientation);
	if (held) hold(held.startsWith('landscape') ? 'portrait-primary' : lastLandscape);
}

globalThis.screen?.orientation?.addEventListener('change', orientationChanged);
// Gira+ unlocks the orientation as the trip screen opens; look once that's done (the app may already be sideways, or
// hold this trip's orientation again after a rebuild). Only when a trip starts: the trip store updates every second.
// The app starts with no trip until Gira+ reads it back, so the saved hold is only dropped when a running trip ends.
let tripStart: ReturnType<typeof setTimeout> | undefined;
let inTrip = false;
currentTrip.subscribe(trip => {
	if (trip === null) {
		if (inTrip) save(null);
		inTrip = false;
		clearTimeout(tripStart);
		heldOrientation.set(null);
		return;
	}
	if (inTrip) {
		// A trip just started has no code until VAIMOO confirms it; save a hold taken before then once the code arrives
		const held = get(heldOrientation);
		if (held && trip.code && savedCode !== trip.code) save({ code: trip.code, held, lastLandscape });
		return;
	}
	inTrip = true;
	tripStart = setTimeout(() => {
		const before = saved();
		const code = get(currentTrip)?.code;
		if (android() && before && before.code === code && get(heldOrientation) === null) {
			lastLandscape = before.lastLandscape;
			hold(before.held);
			return;
		}
		if (before && code && before.code !== code) save(null); // left from a trip that ended while the app was closed
		orientationChanged();
	}, 500);
});
// The hold is the activity's; set it again on coming back in case Android rebuilt the activity meanwhile
if (android()) {
	void App.addListener('resume', () => {
		const held = get(heldOrientation);
		if (held) void ScreenOrientation.lock({ orientation: held }).catch(() => {});
	}).catch(() => {});
}
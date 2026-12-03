import { get } from 'svelte/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ locks: [] as string[], orientation: 'portrait-primary' }));
vi.mock('$lib/gira-api/api');
vi.mock('@capacitor/core', async importOriginal => ({ ...await importOriginal<object>(), Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: () => Promise.resolve({ remove: async () => {} }) } }));
vi.mock('@capacitor/screen-orientation', () => ({ ScreenOrientation: { lock: async ({ orientation }: { orientation: string }) => void mocks.locks.push(orientation) } }));

Object.defineProperty(globalThis.screen, 'orientation', { configurable: true, value: { get type() { return mocks.orientation; }, addEventListener: () => {} } });

const { heldOrientation, orientationChanged, rotateHeld } = await import('$lib/trip-orientation');
const { currentTrip } = await import('$lib/trip');
type Trip = Parameters<typeof currentTrip.set>[0];
const KEY = 'multi/tripOrientation';

describe('a trip\'s landscape', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		currentTrip.set(null);
		localStorage.removeItem(KEY);
		mocks.locks.length = 0;
		mocks.orientation = 'portrait-primary';
	});

	it('leaves the orientation to Android until the trip screen first turns to landscape, then holds it', () => {
		currentTrip.set({ code: 'T1' } as Trip);
		orientationChanged();
		expect(get(heldOrientation)).toBeNull();
		expect(mocks.locks).toEqual([]);
		mocks.orientation = 'landscape-secondary';
		orientationChanged();
		expect(get(heldOrientation)).toBe('landscape-secondary');
		expect(mocks.locks).toEqual(['landscape-secondary']);
		// another app opened upright doesn't change what's held
		mocks.orientation = 'portrait-primary';
		orientationChanged();
		expect(get(heldOrientation)).toBe('landscape-secondary');
	});

	it('switches between portrait and the same side of landscape with the rotate button', () => {
		currentTrip.set({ code: 'T1' } as Trip);
		mocks.orientation = 'landscape-secondary';
		orientationChanged();
		rotateHeld();
		expect(get(heldOrientation)).toBe('portrait-primary');
		rotateHeld();
		expect(get(heldOrientation)).toBe('landscape-secondary');
	});

	it("holds the trip's orientation again when Android rebuilt the app mid-trip", async () => {
		currentTrip.set({ code: 'T1' } as Trip);
		mocks.orientation = 'landscape-secondary';
		orientationChanged();
		// the rebuilt app: fresh modules, upright, and no trip until Gira+ reads it back from the server
		vi.resetModules();
		const fresh = await import('$lib/trip-orientation');
		const freshTrip = (await import('$lib/trip')).currentTrip;
		mocks.orientation = 'portrait-primary';
		mocks.locks.length = 0;
		freshTrip.set({ code: 'T1' } as Trip);
		vi.advanceTimersByTime(500);
		expect(get(fresh.heldOrientation)).toBe('landscape-secondary');
		expect(mocks.locks).toEqual(['landscape-secondary']);
	});

	it('saves a hold taken before the trip had its code', () => {
		currentTrip.set({ code: '' } as Trip);
		mocks.orientation = 'landscape-primary';
		orientationChanged();
		expect(localStorage.getItem(KEY)).toBeNull();
		currentTrip.set({ code: 'T2' } as Trip);
		expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toMatchObject({ code: 'T2', held: 'landscape-primary' });
	});

	it('drops a hold left from a trip that ended while the app was closed', () => {
		localStorage.setItem(KEY, JSON.stringify({ code: 'OLD', held: 'landscape-primary', lastLandscape: 'landscape-primary' }));
		currentTrip.set({ code: 'T3' } as Trip);
		vi.advanceTimersByTime(500);
		expect(get(heldOrientation)).toBeNull();
		expect(localStorage.getItem(KEY)).toBeNull();
	});

	it('looks only when a trip starts, not on every trip update', () => {
		currentTrip.set({ code: 'T1' } as Trip);
		currentTrip.set({ code: 'T1', distance: 5 } as unknown as Trip);
		expect(vi.getTimerCount()).toBe(1);
		mocks.orientation = 'landscape-primary';
		vi.advanceTimersByTime(500);
		expect(mocks.locks).toEqual(['landscape-primary']);
	});

	it('holds nothing outside a trip, and lets go when the trip ends', () => {
		mocks.orientation = 'landscape-primary';
		orientationChanged();
		expect(get(heldOrientation)).toBeNull();
		currentTrip.set({ code: 'T1' } as Trip);
		orientationChanged();
		expect(get(heldOrientation)).toBe('landscape-primary');
		currentTrip.set(null);
		expect(get(heldOrientation)).toBeNull();
	});
});
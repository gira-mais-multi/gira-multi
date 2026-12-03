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

describe('a trip\'s landscape', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		currentTrip.set(null);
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

	it("holds the trip's orientation again when Android rebuilt the app mid-trip", () => {
		currentTrip.set({ code: 'T1' } as Trip);
		mocks.orientation = 'landscape-secondary';
		orientationChanged();
		// the rebuilt app starts with nothing held and upright, the same trip running
		heldOrientation.set(null);
		currentTrip.set(null);
		localStorage.setItem('multi/tripOrientation', JSON.stringify({ code: 'T1', held: 'landscape-secondary', lastLandscape: 'landscape-secondary' }));
		mocks.orientation = 'portrait-primary';
		mocks.locks.length = 0;
		currentTrip.set({ code: 'T1' } as Trip);
		vi.advanceTimersByTime(500);
		expect(get(heldOrientation)).toBe('landscape-secondary');
		expect(mocks.locks).toEqual(['landscape-secondary']);
	});

	it('looks only when a trip starts, not on every trip update', () => {
		currentTrip.set({ code: 'T1' } as Trip);
		currentTrip.set({ code: 'T1', distance: 5 } as unknown as Trip);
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
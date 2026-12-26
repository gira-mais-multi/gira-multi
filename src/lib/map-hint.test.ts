import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type maplibregl from 'maplibre-gl';
import { heldMap, HINT_MS, HINT_TIMES, holdHint, tappedMap } from '$lib/map-hint';
import { DOUBLE_TAP_MS, holdForDestination } from '$lib/map-pick';

vi.mock('$lib/gira-api/api');

describe('the "hold the map" hint', () => {
	beforeEach(() => {
		localStorage.clear();
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.runAllTimers();
		vi.useRealTimers();
	});

	it('shows for a moment after a tap that did nothing, a few times at most', () => {
		for (let i = 0; i < HINT_TIMES; i++) {
			tappedMap();
			expect(get(holdHint)).toBe(true);
			vi.advanceTimersByTime(HINT_MS);
			expect(get(holdHint)).toBe(false);
		}
		tappedMap();
		expect(get(holdHint)).toBe(false);
	});

	it('never shows again once the map was held', () => {
		heldMap();
		tappedMap();
		expect(get(holdHint)).toBe(false);
	});

	it('leaves a double tap, which zooms the map, alone', () => {
		const tap = { target: { getZoom: () => 14 } } as unknown as maplibregl.MapMouseEvent;
		expect(holdForDestination(tap)).toBe(true);
		holdForDestination(tap);
		vi.advanceTimersByTime(DOUBLE_TAP_MS);
		expect(get(holdHint)).toBe(false);
		holdForDestination(tap);
		vi.advanceTimersByTime(DOUBLE_TAP_MS);
		expect(get(holdHint)).toBe(true);
	});
});
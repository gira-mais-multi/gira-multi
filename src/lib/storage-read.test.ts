// Gira+ Multi: what's kept on the phone is never written over because it couldn't be read once
import { get } from 'svelte/store';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ stored: new Map<string, string>, failing: true }));
vi.mock('@capacitor/preferences', () => ({
	Preferences: {
		get: async ({ key }: { key: string }) => {
			if (mocks.failing) throw new Error('storage busy');
			return { value: mocks.stored.get(key) ?? null };
		},
		set: async ({ key, value }: { key: string, value: string }) => void mocks.stored.set(key, value),
		remove: async ({ key }: { key: string }) => void mocks.stored.delete(key),
	},
}));
vi.mock('$lib/gira-api/api');

import { addDockNote, dockNotes } from '$lib/dock-notes';
import { favourites, saveFavourite } from '$lib/favourites';
import { falseTrips, toggleFalseTrip } from '$lib/trip-marks';

const home = { type: 'location' as const, lat: 38.75, lng: -9.15, name: 'Casa' };
const work = { type: 'location' as const, lat: 38.71, lng: -9.14, name: 'Trabalho' };

beforeEach(() => {
	mocks.stored.clear();
	mocks.failing = true;
});

it('keeps the saved favourites', async () => {
	mocks.stored.set('multiFavourites', JSON.stringify([{ id: '1', kind: 'home', label: '', destination: home }]));
	await expect(saveFavourite(work, 'work')).rejects.toThrow();
	mocks.failing = false;
	await saveFavourite(work, 'work');
	expect(get(favourites).map(f => f.kind)).toEqual(['home', 'work']);
	expect(JSON.parse(mocks.stored.get('multiFavourites')!)).toHaveLength(2);
});

it('keeps the dock notes and the false trip marks', async () => {
	mocks.stored.set('multi/dockNotes', JSON.stringify({ 481: ['2'] }));
	mocks.stored.set('multi/falseTrips', JSON.stringify(['7']));
	await expect(addDockNote('481', '5')).rejects.toThrow();
	await expect(toggleFalseTrip('8')).rejects.toThrow();
	mocks.failing = false;
	await addDockNote('481', '5');
	await toggleFalseTrip('8');
	expect(get(dockNotes)).toEqual({ 481: ['2', '5'] });
	expect([...get(falseTrips)]).toEqual(['7', '8']);
});
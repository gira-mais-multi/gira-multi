import { get } from 'svelte/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Coord } from '$lib/osrm';

const mocks = vi.hoisted(() => ({ walks: [] as { from: Coord, to: Coord }[], name: (_name: string) => {} }));
vi.mock('$lib/geocoding', () => ({ reverseGeocode: () => new Promise(resolve => mocks.name = resolve) }));
vi.mock('$lib/gira-api/api');
vi.mock('$lib/osrm', () => ({
	osrmRoute: async (_profile: string, from: Coord, to: Coord) => {
		mocks.walks.push({ from, to });
		return { distance: 1000, duration: 600, geometry: { coordinates: [[from.lng, from.lat], [to.lng, to.lat]] } };
	},
	osrmTable: async () => null,
}));

import { currentPos } from '$lib/location';
import { cancelPick, pick, takeMapSpot, takePick } from '$lib/favourites';
import { chooseStart, chooseStartOnMap, endPlan, PLAN_LINE_PX, planFrom, planLine, planLineHeight, startFromHere } from '$lib/plan';
import { alreadyThere, withPlanOrigin } from '$lib/plan-origin';
import { currentRoute, routeDestination } from '$lib/routing';
import { currentTrip, type ActiveTrip } from '$lib/trip';
import { appSettings } from '$lib/settings';

const phone = { coords: { latitude: 38.70, longitude: -9.14, accuracy: 5 }, timestamp: 0 } as unknown as GeolocationPosition;
const home = { type: 'location' as const, lat: 38.75, lng: -9.15, name: 'Casa' };
const destination = { type: 'location' as const, lat: 38.77, lng: -9.10, name: 'Oriente' };
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe('Plan mode', () => {
	beforeEach(async () => {
		appSettings.set({ locale: 'pt' } as never);
		planFrom.set(null);
		pick.set(null);
		routeDestination.set(null);
		currentTrip.set(null);
		currentPos.set(phone);
		await settle();
		mocks.walks.length = 0;
	});

	it('stands its starting point in for the phone\'s position, and leaves it alone otherwise', () => {
		expect(withPlanOrigin(phone)).toBe(phone);
		planFrom.set(home);
		expect(withPlanOrigin(phone)?.coords).toMatchObject({ latitude: 38.75, longitude: -9.15, accuracy: 5 });
		expect(withPlanOrigin(null)?.coords).toMatchObject({ latitude: 38.75, longitude: -9.15 });
	});

	it('is chosen like a favourite\'s place, and plans the destination again from it with the planner of Gira+', async () => {
		routeDestination.set(destination);
		await settle();
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.70, lng: -9.14 });

		pick.set({ kind: 'from' });
		expect(takePick(home)).toBe(true);
		await settle();
		expect(get(planFrom)).toEqual(home);
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.75, lng: -9.15 });
		expect(get(routeDestination)).toEqual(destination);
	});

	it('ignores the phone moving, then hands the route back to it', async () => {
		planFrom.set(home);
		routeDestination.set(destination);
		await settle();
		const planned = mocks.walks.length;
		// far away, and then right at the destination: neither re-plans nor ends the route
		currentPos.set({ ...phone, coords: { ...phone.coords, latitude: 38.60 } });
		currentPos.set({ ...phone, coords: { ...phone.coords, latitude: 38.77, longitude: -9.10 } });
		await settle();
		expect(mocks.walks).toHaveLength(planned);
		expect(get(routeDestination)).toEqual(destination);

		currentPos.set(phone);
		expect(endPlan()).toBe(true);
		await settle();
		expect(get(planFrom)).toBeNull();
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.70, lng: -9.14 });
	});

	it('shows the route from the last start chosen, also when it changes while a route is being worked out', async () => {
		routeDestination.set(destination);
		planFrom.set(home);
		planFrom.set({ ...home, lat: 38.72, name: 'Trabalho' }); // before the route from home is in
		await settle();
		await settle();
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.72, lng: -9.15 });
		planFrom.set(home);
		endPlan();
		await settle();
		await settle();
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.70, lng: -9.14 });
	});

	it('takes no start during a trip, such as a held spot named only after the trip began', () => {
		currentTrip.set({ code: 'T1' } as ActiveTrip);
		planFrom.set(home);
		expect(get(planFrom)).toBeNull();
	});

	it('keeps its start for another destination, and ends with the route', async () => {
		routeDestination.set(destination);
		planFrom.set(home);
		await settle();
		routeDestination.set({ type: 'location' as const, lat: 38.72, lng: -9.13, name: 'Saldanha' });
		await settle();
		await settle();
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.75, lng: -9.15 });
		chooseStart();
		routeDestination.set(null);
		expect(get(planFrom)).toBeNull();
		expect(get(pick)).toBeNull();
		routeDestination.set(destination);
		await settle();
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.70, lng: -9.14 });
	});

	it('shows its line with a destination outside a trip, except while the search takes the start', () => {
		expect(get(planLine)).toBe(false);
		routeDestination.set(destination);
		expect(get(planLineHeight)).toBe(PLAN_LINE_PX);
		chooseStart();
		expect(get(planLineHeight)).toBe(0);
		chooseStartOnMap();
		expect(get(planLine)).toBe(true);
		pick.set({ kind: 'home' }); // the bar is then about the favourite's place
		expect(get(planLine)).toBe(false);
		cancelPick();
		expect(get(planLine)).toBe(true);
		currentTrip.set({ code: 'T1' } as ActiveTrip);
		expect(get(planLine)).toBe(false);
	});

	it('goes back to the phone from "Your location"', async () => {
		routeDestination.set(destination);
		planFrom.set(home);
		await settle();
		chooseStart();
		startFromHere();
		await settle();
		await settle();
		expect(get(pick)).toBeNull();
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.70, lng: -9.14 });
	});

	it('plans from a spot on the map at once, and once: its address only renames it', async () => {
		routeDestination.set(destination);
		await settle();
		mocks.walks.length = 0;
		chooseStartOnMap();
		expect(takeMapSpot(38.73, -9.12)).toBe(true);
		expect(get(planFrom)).toMatchObject({ lat: 38.73, lng: -9.12, name: 'Local selecionado' });
		await settle();
		const walks = mocks.walks.length;
		expect(walks).toBeGreaterThan(0);
		mocks.name('Rua Augusta');
		await settle();
		await settle();
		expect(get(planFrom)?.name).toBe('Rua Augusta');
		expect(mocks.walks).toHaveLength(walks);
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.73, lng: -9.12 });
	});

	it('keeps a destination the phone is already at, so another start can be chosen, until the rider has left it', async () => {
		const here = { type: 'location' as const, lat: 38.7001, lng: -9.14, name: 'Casa' };
		routeDestination.set(here);
		await settle();
		currentPos.set({ ...phone });
		expect(get(routeDestination)).toEqual(here);
		planFrom.set({ ...home, name: 'Trabalho' });
		await settle();
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.75, lng: -9.15 });
		startFromHere();
		await settle();
		currentPos.set({ ...phone });
		expect(get(routeDestination)).toEqual(here);
		// left, then back: Gira+ clears it as reached
		currentPos.set({ ...phone, coords: { ...phone.coords, latitude: 38.71 } });
		currentPos.set({ ...phone });
		expect(get(routeDestination)).toBeNull();
	});

	it('decides about a destination chosen before the phone\'s first position once that comes', async () => {
		currentPos.set(null);
		routeDestination.set({ type: 'location', lat: 38.7001, lng: -9.14, name: 'Casa' });
		await settle();
		expect(get(currentRoute)).toBeNull();
		currentPos.set({ ...phone });
		await settle();
		expect(get(routeDestination)?.name).toBe('Casa');
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.70, lng: -9.14 });
		expect(get(alreadyThere)).toBe(true);

		routeDestination.set(null);
		currentPos.set(null);
		routeDestination.set(destination);
		currentPos.set({ ...phone });
		await settle();
		expect(get(alreadyThere)).toBe(false);
		expect(get(currentRoute)?.origin).toEqual({ lat: 38.70, lng: -9.14 });
	});

	it('still clears a destination on arriving, and follows the phone during a trip', async () => {
		routeDestination.set(destination);
		await settle();
		currentPos.set({ ...phone, coords: { ...phone.coords, latitude: 38.77, longitude: -9.10 } });
		expect(get(routeDestination)).toBeNull();
		currentPos.set(phone);
		routeDestination.set({ ...destination, lat: 38.7001, lng: -9.14 });
		expect(get(alreadyThere)).toBe(true);
		currentTrip.set({ code: 'T1' } as ActiveTrip);
		expect(get(alreadyThere)).toBe(false);
		currentTrip.set(null);
	});

	it('ends when a trip starts', async () => {
		routeDestination.set(destination);
		planFrom.set(home);
		await settle();
		currentTrip.set({ code: 'T1' } as ActiveTrip);
		expect(get(planFrom)).toBeNull();
		currentTrip.set(null);
	});
});
// Gira+ Multi: Plan mode's starting point. While it's set, Gira+'s route planner starts from it instead of the phone's
// position, and the phone's movement doesn't re-plan or end the route (one-line hooks in routing.ts). Kept apart
// from plan.ts, which reacts to Gira+'s routing, so routing.ts can import this without a cycle.
import { get, writable } from 'svelte/store';
import type { SearchHistoryEntry } from './search-history';

/** Where the planned route starts instead of the phone's position, or null for Gira+'s normal routing. */
export const planFrom = writable<SearchHistoryEntry | null>(null);

export function planning() {
	return get(planFrom) !== null;
}

/** Whether the phone was already at the destination when it was chosen, and still is (plan.ts keeps this up to date). */
export const alreadyThere = writable(false);

/**
 * Whether the phone moving leaves the route alone: in Plan mode, and with a destination chosen where the phone already
 * is. Gira+ would clear that one as reached within seconds, before the rider can say where to start from.
 */
export const keepsRoute = () => planning() || get(alreadyThere);

type Start = SearchHistoryEntry | null;
/** Whether two starts are the same spot, whatever they're called. */
export const sameStart = (a: Start, b: Start) => a?.lat === b?.lat && a?.lng === b?.lng;

/** The start the planner last read, to tell a route from a start that changed while it was being worked out. */
let usedStart: Start = null;

/** True when the start changed since the planner read it, so what it's working out is no longer the route asked for. */
export const planStartChanged = () => !sameStart(get(planFrom), usedStart);

/** The phone's position as Gira+'s planner reads it, or the plan's starting point standing in for it. */
export function withPlanOrigin<T extends { coords: { latitude: number, longitude: number } }>(position: T | null): T | null {
	const from = get(planFrom);
	usedStart = from;
	if (!from) return position;
	return { ...position, coords: { ...position?.coords, latitude: from.lat, longitude: from.lng } } as T;
}
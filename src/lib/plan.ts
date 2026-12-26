// Gira+ Multi: Plan mode, a route from somewhere other than the phone's position. With a route showing outside a trip,
// a line above Gira+'s search bar says where it starts (PlanFrom.svelte): the phone's position, or a place chosen by
// tapping it, picked like a favourite's place (a search result, a favourite, a recent search, or a spot or station
// tapped on the map). Gira+'s own planner then works out the route from there: walking, or walk, ride and walk through
// the stations with bikes and free docks right now. The start lasts as long as the route: clearing the destination, a
// trip starting or logging out hands the next route back to the phone's position. Choosing another destination keeps it.
import { derived, get } from 'svelte/store';
import { token } from './account';
import { cancelPick, pick } from './favourites';
import { currentPos } from './location';
import { alreadyThere, planFrom, sameStart } from './plan-origin';
import { currentRoute, routeDestination } from './routing';
import type { SearchHistoryEntry } from './search-history';
import { currentTrip } from './trip';
import { distanceBetweenCoords } from './utils';

export { planFrom, planning } from './plan-origin';

/** The height the start line adds above Gira+'s search pill. */
export const PLAN_LINE_PX = 44;

/** Whether the start line shows: with a destination outside a trip, unless the search is taking the start or a favourite's place. */
export const planLine = derived([routeDestination, currentTrip, pick], ([destination, trip, choosing]) => {
	const free = choosing === null || (choosing.kind === 'from' && choosing.onMap === true);
	return destination !== null && trip === null && free;
});
/** What it adds to the search bar's height, for the map and the lines below the bar (+page.svelte). */
export const planLineHeight = derived(planLine, shown => shown ? PLAN_LINE_PX : 0);

/** Plans the current destination again, from the new starting point (Gira+ re-plans a destination without a route). */
function replan() {
	const destination = get(routeDestination);
	if (!destination) return;
	currentRoute.set(null);
	routeDestination.set({ ...destination });
}

/** Starts choosing where the route starts, in the search (not during a trip, which ends any plan). */
export function chooseStart() {
	if (get(currentTrip) === null) pick.set({ kind: 'from' });
}

/** Chooses it on the map instead, where a tap is enough (map-pick.ts). */
export function chooseStartOnMap() {
	if (get(currentTrip) === null) pick.set({ kind: 'from', onMap: true });
}

/** "Your location": back to the phone's position, if the route started elsewhere. */
export function startFromHere() {
	cancelPick();
	endPlan();
}

/** Back to the phone's position. True when a plan was on. */
export function endPlan(): boolean {
	if (!get(planFrom)) return false;
	planFrom.set(null);
	replan();
	return true;
}

let following: SearchHistoryEntry | null = null;
planFrom.subscribe(from => {
	const moved = !sameStart(from, following); // not when a spot on the map only got its address
	following = from;
	if (!from || !moved) return;
	if (get(currentTrip)) return planFrom.set(null); // chosen just before a trip started
	replan();
});
/**
 * A destination this close when chosen counts as where the phone is: a little over the 40 m at which Gira+ clears a
 * route as reached (routing.ts), as a position can be off by that much. Further than AWAY_M, the rider has left, and
 * coming back is arriving.
 */
const THERE_M = 60;
const AWAY_M = 120;
function metresTo(place: { lat: number, lng: number }) {
	const at = get(currentPos)?.coords;
	return at ? distanceBetweenCoords(at.latitude, at.longitude, place.lat, place.lng) * 1000 : Infinity;
}
/** Chosen before the phone's first position, so whether it's there is only known once that comes. */
let unplaced = false;
currentPos.subscribe(pos => {
	const destination = get(routeDestination);
	if (!pos || !destination || !get(alreadyThere)) return;
	if (metresTo(destination) > (unplaced ? THERE_M : AWAY_M)) alreadyThere.set(false);
	if (unplaced && !get(planFrom)) replan(); // routing.ts skipped this position, the first it could plan from
	unplaced = false;
});
let lastDestination: { lat: number, lng: number } | null = null;
routeDestination.subscribe(destination => {
	// The same spot set again is only its address arriving, or the route planned again
	const same = destination?.lat === lastDestination?.lat && destination?.lng === lastDestination?.lng;
	lastDestination = destination;
	if (!same) {
		const outsideTrip = destination !== null && get(currentTrip) === null;
		unplaced = outsideTrip && !get(currentPos);
		alreadyThere.set(unplaced || outsideTrip && metresTo(destination) < THERE_M);
	}
	if (destination) return;
	planFrom.set(null);
	if (get(pick)?.kind === 'from') cancelPick();
});
// Logging out ends the plan along with the route
token.subscribe(session => {
	if (session === null) planFrom.set(null);
});
// A trip starting ends the plan, and from then on the phone's movement counts
currentTrip.subscribe(trip => {
	if (!trip) return;
	alreadyThere.set(false);
	if (get(planFrom)) endPlan();
});
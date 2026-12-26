// Gira+ Multi: Plan mode, a route from somewhere other than the phone's position. The starting point is picked like a
// favourite's place (a search result, a favourite, a recent search, a station tapped on the map or a spot held on it),
// then Gira+'s own planner works out the route from there: walking, or walk, ride and walk through the stations with
// bikes and free docks right now. It's started from the "From…" button on Gira+'s times line (PlanChip.svelte) and shown
// as a "From" line above Gira+'s search bar (PlanFrom.svelte), so the bar reads From / To. Leaving it (that line's X, or
// a trip starting) hands the route back to Gira+'s normal routing from the phone. Clearing the destination keeps the
// start, ready for another destination.
import { get } from 'svelte/store';
import { token } from './account';
import { pick } from './favourites';
import { planFrom } from './plan-origin';
import { currentRoute, routeDestination } from './routing';
import { currentTrip } from './trip';

export { planFrom, planning } from './plan-origin';

/** Plans the current destination again, from the new starting point (Gira+ re-plans a destination without a route). */
function replan() {
	const destination = get(routeDestination);
	if (!destination) return;
	currentRoute.set(null);
	routeDestination.set({ ...destination });
}

/** Starts choosing where the route starts (not during a trip, which ends any plan). */
export function chooseStart() {
	if (get(currentTrip) === null) pick.set({ kind: 'from' });
}

/** Back to the phone's position. True when a plan was on. */
export function endPlan(): boolean {
	if (!get(planFrom)) return false;
	planFrom.set(null);
	replan();
	return true;
}

let following: unknown = null;
planFrom.subscribe(from => {
	if (from === following) return;
	following = from;
	if (from && get(currentTrip)) return planFrom.set(null); // a held spot named only once a trip had started
	if (from) replan();
});
// Logging out ends the plan along with the route
token.subscribe(session => {
	if (session === null) planFrom.set(null);
});
// A trip starting ends the plan
currentTrip.subscribe(trip => {
	if (trip && get(planFrom)) endPlan();
});
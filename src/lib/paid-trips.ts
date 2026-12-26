// Gira+ Multi: paid trips in the history. A trip counts as paid when VAIMOO reports a cost above zero. The cost is
// shown in euros, the way the profile shows the balance.
import type { CompletedTrip } from '$lib/gira-api/models';

/** Pages loaded by themselves with "Paid only" on, before offering to look further back. Gira+ loads 15 trips a page. */
export const PAID_AUTO_PAGES = 10;

/** Between looks at a page that is already on its way. */
const LOADING_WAIT_MS = 200;

export const isPaidTrip = (trip: CompletedTrip) => (trip.cost ?? 0) > 0;

export const formatTripCost = (cost: number) => `${cost.toFixed(2)}€`;

type AutoLoad = { inView: () => boolean, done: () => boolean, count: () => number, load: () => Promise<void>, settle: () => Promise<void>, limit: number };

/**
 * Load pages while the end of the list stays in view, at most `limit`. Returns how many were loaded. Gira+'s own loader
 * returns at once while a page is already on its way, so a page counts only once `count` (the trips loaded) has grown.
 */
export async function loadWhileInView({ inView, done, count, load, settle, limit }: AutoLoad) {
	let pages = 0;
	while (pages < limit && inView() && !done()) {
		const before = count();
		await load();
		await settle();
		if (count() === before) await new Promise(resolve => setTimeout(resolve, LOADING_WAIT_MS));
		if (count() > before) pages++;
	}
	return pages;
}
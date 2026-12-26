// Gira+ Multi: the dock check. Once a trip's bike reports being docked, a card asks the rider to wait by the dock, then
// says whether the trip ended. It's fed by ghost-trip.ts (docked, still open after a while), backend-sync.ts (the bike
// reported an end failure) and trip.ts (the trip ended). Nothing is requested for it; it only shows what Gira+ learns.
import { writable } from 'svelte/store';

/** How long "Trip ended" stays before the usual trip rating takes its place. */
export const ENDED_SHOWN_MS = 3000;

export type DockCheckKind = 'waiting' | 'ended' | 'stuck' | 'problem';
export type DockCheck = { kind: DockCheckKind, tripCode: string };

export const dockCheck = writable<DockCheck | null>(null);

let current: DockCheck | null = null;
/** A stuck or problem card the rider dismissed: if its trip ends after all, the card still says so. */
let dismissed: DockCheck | null = null;
let endedTimer: ReturnType<typeof setTimeout> | undefined;

function show(next: DockCheck | null) {
	clearTimeout(endedTimer);
	endedTimer = undefined;
	current = next;
	dockCheck.set(next);
}

/** The trip's bike reported being docked with no trip. A problem card gives way to it: the bike locked after all. */
export function dockSignalled(tripCode: string) {
	if (current?.tripCode === tripCode && current.kind !== 'problem') return;
	show({ kind: 'waiting', tripCode });
}

/** The bike's last word on this trip was a problem, whether or not the rider dismissed the card. */
export function dockHadProblem(tripCode: string) {
	const last = current ?? dismissed;
	return last?.tripCode === tripCode && last.kind === 'problem';
}

/** The trip stayed open long after its bike reported being docked. Dismissing an earlier problem doesn't hide this. */
export function dockStuck(tripCode: string) {
	if (current?.kind === 'stuck' || (current?.tripCode !== tripCode && !dockHadProblem(tripCode))) return;
	show({ kind: 'stuck', tripCode });
}

/** The bike reported it couldn't end the trip. */
export function dockProblem(tripCode: string) {
	if (current?.tripCode === tripCode && current.kind === 'problem') return;
	show({ kind: 'problem', tripCode });
}

/** The trip ended. Says so only if the card was already following that trip, then clears itself. */
export function dockTripEnded(tripCode: string) {
	const following = current?.tripCode === tripCode || dismissed?.tripCode === tripCode;
	if (!following || current?.kind === 'ended') return;
	dismissed = null;
	show({ kind: 'ended', tripCode });
	endedTimer = setTimeout(() => show(null), ENDED_SHOWN_MS);
}

/** The trip is no longer followed (account switch, sync stopped). "Trip ended" is left to clear itself. */
export function dockCheckReset() {
	dismissed = null;
	if (current?.kind === 'ended') return;
	show(null);
}

/** "Not now" on the card. */
export function dismissDockCheck() {
	if (current?.kind === 'stuck' || current?.kind === 'problem') dismissed = current;
	show(null);
}
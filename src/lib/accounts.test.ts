import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VaimooSession } from '$lib/vaimoo-api/types';
import * as account from '$lib/account';
import * as trip from '$lib/trip';
import * as fallback from '$lib/unlock-fallback';
import * as ghost from '$lib/ghost-trip';
import * as accounts from './accounts';
import { startupLogin } from '$lib/startup-login';
import { forgetSnapshot, knownSnapshot, rememberSnapshot } from '$lib/account-snapshot';
import { InvalidCredentialsError } from '$lib/vaimoo-api/client';

const mocks = vi.hoisted(() => ({
	preferences: new Map<string, string>,
	loginWithEmel: vi.fn(),
	refreshVaimooSession: vi.fn(),
	stopBackendSync: vi.fn(),
	logOut: vi.fn(),
	refreshInFlight: null as Promise<unknown> | null,
	statusInFlight: null as Promise<unknown> | null,
	refreshTripStatus: vi.fn(async () => null),
	remainingCredit: vi.fn(async () => ({ remainingCredit: 4.5 })),
	subscriptionUsage: vi.fn(async () => [] as unknown[]),
}));

vi.mock('@capacitor/preferences', () => ({
	Preferences: {
		get: vi.fn(async ({ key }: { key: string }) => ({ value: mocks.preferences.get(key) ?? null })),
		set: vi.fn(async ({ key, value }: { key: string, value: string }) => { mocks.preferences.set(key, value); }),
		remove: vi.fn(async ({ key }: { key: string }) => { mocks.preferences.delete(key); }),
	},
}));
vi.mock('$lib/account', async () => {
	const { writable } = await import('svelte/store');
	const token = writable<unknown>(null);
	const userCredentials = writable<{ email: string, password: string } | null>(null);
	mocks.logOut.mockImplementation(async () => {
		token.set(null);
		userCredentials.set(null);
	});
	return {
		token,
		userCredentials,
		user: writable(null),
		accountInfo: writable(null),
		logOut: mocks.logOut,
		refreshAccountInfo: vi.fn(async () => ({})),
		updateUserInfo: vi.fn(async () => {}),
		tokenRefreshInFlight: () => mocks.refreshInFlight,
	};
});
vi.mock('$lib/trip', async () => {
	const { writable } = await import('svelte/store');
	return { currentTrip: writable(null), tripRating: writable({ currentRating: null }), DEBUG_TRIP_CODE: 'DEBUG-TRIP', tripStatusInFlight: () => mocks.statusInFlight, refreshTripStatus: mocks.refreshTripStatus };
});
vi.mock('$lib/gira-api/backend-sync', () => ({ stopBackendSync: mocks.stopBackendSync }));
vi.mock('$lib/error-reporting', () => ({ reportApiError: vi.fn() }));
vi.mock('$lib/vaimoo-api/client', () => {
	class VaimooApiError extends Error {
		code = null;

		errors = [];
	}
	class InvalidCredentialsError extends VaimooApiError {}
	return {
		VaimooApiError,
		InvalidCredentialsError,
		loginWithEmel: mocks.loginWithEmel,
		refreshVaimooSession: mocks.refreshVaimooSession,
		getVaimooRemainingCredit: mocks.remainingCredit,
		getVaimooSubscriptionUsage: mocks.subscriptionUsage,
	};
});

const ALICE = { email: 'alice@example.com', password: 'alice-pass', name: 'Alice', userId: 1, refreshToken: 'alice-refresh' };
const BOB = { email: 'bob@example.com', password: 'bob-pass', name: 'Bob', userId: 2, refreshToken: 'bob-refresh' };

function session(userId: number, email: string, refreshToken = `refresh-${userId}-new`) {
	return {
		accessToken: `access-${userId}`,
		refreshToken,
		userId,
		expiresAt: Date.now() + 300_000,
		user: { userId, tenantId: 'tenant', email, firstName: 'User', lastName: String(userId) },
	} as unknown as VaimooSession;
}

function tokenFor(userId: number, refreshToken: string) {
	return { accessToken: `access-${userId}`, refreshToken, expiration: Date.now() + 300_000, userId, tenantId: 'tenant' };
}

let stopTracking: (() => void) | null = null;

/** A clean slate for each test: the stores are shared module state, so reset them before tracking starts. */
async function setup(saved: unknown[] = [], active: typeof ALICE | null = null) {
	mocks.preferences.clear();
	forgetSnapshot();
	account.accountInfo.set(null);
	if (saved.length) mocks.preferences.set('multi/accounts', JSON.stringify(saved));
	account.token.set(null);
	account.userCredentials.set(null);
	account.user.set(null);
	trip.currentTrip.set(null);
	accounts.accountPicker.set(null);
	if (active) {
		account.userCredentials.set({ email: active.email, password: active.password });
		account.token.set(tokenFor(active.userId, active.refreshToken));
	}
	stopTracking = await accounts.initAccounts();
	return { account, trip, fallback, accounts };
}

afterEach(() => {
	stopTracking?.();
	stopTracking = null;
});

const stored = () => JSON.parse(mocks.preferences.get('multi/accounts') ?? '[]');

describe('saved accounts', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('saves the account that was already logged in, as upstream Gira+ kept it', async () => {
		const { accounts } = await setup([], ALICE);
		expect(get(accounts.savedAccounts)).toEqual([{ email: ALICE.email, password: ALICE.password, name: ALICE.email, userId: 1, refreshToken: 'alice-refresh' }]);
		expect(stored()).toHaveLength(1);
	});

	it('saves an account on its first login', async () => {
		const { account, accounts } = await setup();
		account.token.set(tokenFor(1, 'alice-refresh'));
		account.userCredentials.set({ email: ALICE.email, password: ALICE.password });
		account.user.set({ email: ALICE.email, name: 'Alice A' });
		expect(get(accounts.savedAccounts)).toEqual([{ email: ALICE.email, password: ALICE.password, name: 'Alice A', userId: 1, refreshToken: 'alice-refresh' }]);
	});

	it('tracks the active account\'s rotating refresh token and leaves the others alone', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		account.token.set(tokenFor(1, 'alice-rotated'));
		expect(get(accounts.savedAccounts)).toEqual([{ ...ALICE, refreshToken: 'alice-rotated' }, BOB]);
		expect(stored()[0].refreshToken).toBe('alice-rotated');
	});

	it('ignores a late token for another account', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		account.token.set(tokenFor(2, 'stray'));
		expect(get(accounts.savedAccounts)[0].refreshToken).toBe('alice-refresh');
	});

	it('skips saved entries it can\'t read', async () => {
		const { accounts } = await setup([ALICE, { email: 'no-password@example.com' }, 'junk']);
		expect(get(accounts.savedAccounts)).toEqual([ALICE]);
	});
});

describe('switchAccount', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('switches with the saved session while it is still valid', async () => {
		const { account, trip, accounts } = await setup([ALICE, BOB], ALICE);
		trip.currentTrip.set({ code: 'ghost' } as never);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));

		expect(await accounts.switchAccount(BOB.email)).toBe('ok');

		expect(mocks.refreshVaimooSession).toHaveBeenCalledWith('bob-refresh');
		expect(mocks.loginWithEmel).not.toHaveBeenCalled();
		expect(mocks.stopBackendSync).toHaveBeenCalled();
		expect(get(trip.currentTrip)).toBeNull();
		expect(get(account.userCredentials)).toEqual({ email: BOB.email, password: BOB.password });
		expect(get(account.token)).toMatchObject({ userId: 2, refreshToken: 'refresh-2-new' });
		expect(get(account.user)).toEqual({ email: BOB.email, name: 'User 2' });
		expect(get(accounts.savedAccounts)[1].refreshToken).toBe('refresh-2-new');
		expect(get(accounts.savedAccounts)[0].refreshToken).toBe('alice-refresh');
	});

	it('loads the pass and balance of the new account before showing it, so they change with the name', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));

		expect(await accounts.switchAccount(BOB.email)).toBe('ok');
		expect(mocks.remainingCredit).toHaveBeenCalledWith(expect.objectContaining({ userId: 2 }));
		expect(get(account.accountInfo)).toEqual({ balance: 4.5, subscription: null });
		expect(account.refreshAccountInfo).not.toHaveBeenCalled();
	});

	it('uses a pass and balance seen in the last 3 minutes at once, and lets Gira+ refresh them after', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		rememberSnapshot(BOB.email, { balance: -1, subscription: null });

		expect(await accounts.switchAccount(BOB.email)).toBe('ok');
		expect(mocks.remainingCredit).not.toHaveBeenCalled();
		expect(get(account.accountInfo)).toEqual({ balance: -1, subscription: null });
		expect(account.refreshAccountInfo).toHaveBeenCalled();
	});

	it('waits for the pass and balance again once what it saw is older than 3 minutes', async () => {
		const { accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		rememberSnapshot(BOB.email, { balance: -1, subscription: null }, Date.now() - accounts.SNAPSHOT_REUSE_MS - 1);

		expect(await accounts.switchAccount(BOB.email)).toBe('ok');
		expect(mocks.remainingCredit).toHaveBeenCalled();
	});

	it('remembers the pass and balance of the account it leaves', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		account.accountInfo.set({ balance: 7, subscription: null } as never);

		expect(await accounts.switchAccount(BOB.email)).toBe('ok');
		expect(knownSnapshot(ALICE.email)).toEqual({ balance: 7, subscription: null });
	});

	it('falls back to the pass and balance refresh of Gira+ when the preload fails', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		mocks.remainingCredit.mockRejectedValueOnce(new Error('offline'));

		expect(await accounts.switchAccount(BOB.email)).toBe('ok');
		expect(get(account.accountInfo)).toBeNull();
		expect(account.refreshAccountInfo).toHaveBeenCalled();
	});

	it('does not hold the switch up for more than 3 seconds waiting for the pass and balance', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		mocks.remainingCredit.mockReturnValueOnce(new Promise(() => {}));
		vi.useFakeTimers();
		try {
			const result = accounts.switchAccount(BOB.email);
			await vi.advanceTimersByTimeAsync(3_000);
			expect(await result).toBe('ok');
		} finally {
			vi.useRealTimers();
		}
		expect(get(account.token)).toMatchObject({ userId: 2 });
		expect(account.refreshAccountInfo).toHaveBeenCalled();
	});

	it('logs in again when the saved session has expired', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockRejectedValue(new Error('expired'));
		mocks.loginWithEmel.mockResolvedValue(session(2, BOB.email));

		expect(await accounts.switchAccount(BOB.email)).toBe('ok');
		expect(mocks.loginWithEmel).toHaveBeenCalledWith(BOB.email, BOB.password);
		expect(get(account.token)).toMatchObject({ userId: 2 });
	});

	it('keeps the active account when the other one\'s password is rejected', async () => {
		const { account, accounts } = await setup([ALICE, { ...BOB, refreshToken: null }], ALICE);
		mocks.loginWithEmel.mockRejectedValue(new InvalidCredentialsError('rejected', null));

		expect(await accounts.switchAccount(BOB.email)).toBe('invalid-credentials');
		expect(mocks.stopBackendSync).not.toHaveBeenCalled();
		expect(get(account.token)).toMatchObject({ userId: 1 });
		expect(get(account.userCredentials)?.email).toBe(ALICE.email);
	});

	it('reports network trouble as a failed switch', async () => {
		const { account, accounts } = await setup([ALICE, { ...BOB, refreshToken: null }], ALICE);
		mocks.loginWithEmel.mockRejectedValue(new Error('offline'));

		expect(await accounts.switchAccount(BOB.email)).toBe('failed');
		expect(get(account.token)).toMatchObject({ userId: 1 });
		expect(get(accounts.switchingTo)).toBeNull();
	});
});

describe('addAccount', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('adds the account and makes it active', async () => {
		const { account, accounts } = await setup([ALICE], ALICE);
		mocks.loginWithEmel.mockResolvedValue(session(2, BOB.email));

		expect(await accounts.addAccount(BOB.email, BOB.password)).toBe(0);
		expect(get(accounts.savedAccounts).map(saved => saved.email)).toEqual([ALICE.email, BOB.email]);
		expect(get(account.userCredentials)?.email).toBe(BOB.email);
		expect(get(account.token)).toMatchObject({ userId: 2 });
	});

	it('adds nothing when the rider backed out before the login came through', async () => {
		const { accounts } = await setup([ALICE], ALICE);
		mocks.loginWithEmel.mockResolvedValue(session(2, BOB.email));
		expect(await accounts.addAccount(BOB.email, BOB.password, { wanted: () => false })).toBe(0);
		expect(get(accounts.savedAccounts)).toEqual([ALICE]);
		expect(accounts.activeEmail()).toBe(ALICE.email);
	});

	it('returns 100 for wrong credentials and saves nothing', async () => {
		const { accounts } = await setup([ALICE], ALICE);
		mocks.loginWithEmel.mockRejectedValue(new InvalidCredentialsError('rejected', null));

		expect(await accounts.addAccount(BOB.email, 'wrong')).toBe(100);
		expect(get(accounts.savedAccounts)).toHaveLength(1);
	});
});

describe('removeAccount', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('removes an inactive account without switching', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		expect(await accounts.removeAccount(BOB.email)).toBe('ok');
		expect(get(accounts.savedAccounts)).toEqual([ALICE]);
		expect(get(account.userCredentials)?.email).toBe(ALICE.email);
	});

	it('switches to the next account before removing the active one', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));

		expect(await accounts.removeAccount(ALICE.email)).toBe('ok');
		expect(get(accounts.savedAccounts).map(saved => saved.email)).toEqual([BOB.email]);
		expect(get(account.userCredentials)?.email).toBe(BOB.email);
	});

	it('keeps the active account when the switch to the next one fails', async () => {
		const { accounts } = await setup([ALICE, { ...BOB, refreshToken: null }], ALICE);
		mocks.loginWithEmel.mockRejectedValue(new Error('offline'));

		expect(await accounts.removeAccount(ALICE.email)).toBe('failed');
		expect(get(accounts.savedAccounts)).toHaveLength(2);
	});

	it('moves on past a saved account whose password no longer works', async () => {
		const carol = { ...BOB, email: 'carol@example.com', userId: 3, refreshToken: 'carol-refresh' };
		const { account, accounts } = await setup([ALICE, { ...BOB, refreshToken: null }, carol], ALICE);
		mocks.loginWithEmel.mockRejectedValue(new InvalidCredentialsError('rejected', null));
		mocks.refreshVaimooSession.mockResolvedValue(session(3, carol.email));

		expect(await accounts.removeAccount(ALICE.email)).toBe('ok');
		expect(get(accounts.savedAccounts).map(saved => saved.email)).toEqual([BOB.email, carol.email]);
		expect(get(account.userCredentials)?.email).toBe(carol.email);
	});

	it('logs out when no other saved account can log in, and keeps those saved', async () => {
		const { account, accounts } = await setup([ALICE, { ...BOB, refreshToken: null }], ALICE);
		mocks.loginWithEmel.mockRejectedValue(new InvalidCredentialsError('rejected', null));

		expect(await accounts.removeAccount(ALICE.email)).toBe('ok');
		expect(get(accounts.savedAccounts).map(saved => saved.email)).toEqual([BOB.email]);
		expect(get(account.userCredentials)).toBeNull();
	});

	it('removes the account it was asked to, even once a switch has made another one active', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		const asked = accounts.activeEmail()!;
		await accounts.switchAccount(BOB.email);

		expect(await accounts.removeAccount(asked)).toBe('ok');
		expect(get(accounts.savedAccounts).map(saved => saved.email)).toEqual([BOB.email]);
		expect(get(account.userCredentials)?.email).toBe(BOB.email);
	});

	it('logs out when removing the last account', async () => {
		const { account, accounts } = await setup([ALICE], ALICE);
		expect(await accounts.removeAccount(ALICE.email)).toBe('ok');
		expect(mocks.logOut).toHaveBeenCalled();
		expect(get(account.token)).toBeNull();
		expect(get(accounts.savedAccounts)).toEqual([]);
	});
});

describe('unlock refused for an active trip', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('offers the other accounts, with the unlock to retry', async () => {
		const { accounts, fallback } = await setup([ALICE, BOB], ALICE);
		const retry = async () => true;
		expect(fallback.offerOtherAccounts(retry)).toBe(true);
		expect(get(accounts.accountPicker)).toEqual({ reason: 'active-trip', retry });
	});

	it('offers nothing with a single account', async () => {
		const { accounts, fallback } = await setup([ALICE], ALICE);
		expect(fallback.offerOtherAccounts(async () => true)).toBe(false);
		expect(get(accounts.accountPicker)).toBeNull();
	});
});

describe('ghost trip', () => {
	afterEach(() => ghost.ghostTripReset());

	it("opens the account picker from the stuck trip card's button, not by itself", async () => {
		const { accounts } = await setup([ALICE, BOB], ALICE);
		ghost.ghostTripSignal('123', 0);
		ghost.ghostTripStillOpen('123', ghost.GHOST_TRIP_AFTER_MS);
		expect(get(accounts.accountPicker)).toBeNull();
		expect(ghost.offerOtherAccount()).toBe(true);
		expect(get(accounts.accountPicker)).toEqual({ reason: 'ghost-trip' });
	});

	it('offers nothing with a single account', async () => {
		const { accounts } = await setup([ALICE], ALICE);
		expect(ghost.offerOtherAccount()).toBe(false);
		expect(get(accounts.accountPicker)).toBeNull();
	});
});

/** A request that's under way until finish() is called, like upstream's shared refresh and trip-check promises. */
function underWay(slot: 'refreshInFlight' | 'statusInFlight', onFinish: () => void) {
	let finish!: () => void;
	mocks[slot] = new Promise<void>(resolve => finish = resolve).then(onFinish).finally(() => mocks[slot] = null);
	return () => finish();
}

describe('a switch while the previous account is busy', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.refreshInFlight = null;
		mocks.statusInFlight = null;
	});

	it('lets a token refresh already under way finish before switching', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		const finish = underWay('refreshInFlight', () => account.token.set(tokenFor(1, 'alice-late')));

		const switching = accounts.switchAccount(BOB.email);
		await Promise.resolve();
		finish();
		expect(await switching).toBe('ok');

		expect(get(account.token)).toMatchObject({ userId: 2 });
		expect(get(accounts.savedAccounts)[0].refreshToken).toBe('alice-late');
	});

	it('lets a trip check already under way finish before switching', async () => {
		const { trip, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		const finish = underWay('statusInFlight', () => trip.currentTrip.set({ code: 'alice-trip', confirmed: true } as never));

		const switching = accounts.switchAccount(BOB.email);
		await Promise.resolve();
		finish();
		// it found a trip nobody was warned about, so the switch stops there; asked again, it goes on
		expect(await switching).toBe('trip');
		expect(get(trip.currentTrip)).not.toBeNull();
		expect(await accounts.switchAccount(BOB.email)).toBe('ok');
		expect(get(trip.currentTrip)).toBeNull();
	});

	it('waits for a trip check that starts while the new account\'s balance loads', async () => {
		const { trip, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		let finish!: () => void;
		mocks.remainingCredit.mockImplementationOnce(async () => {
			finish = underWay('statusInFlight', () => trip.currentTrip.set({ code: 'alice-trip', confirmed: true } as never));
			return { remainingCredit: 1 };
		});

		const switching = accounts.switchAccount(BOB.email);
		await new Promise(resolve => setTimeout(resolve, 10));
		expect(accounts.activeEmail()).toBe(ALICE.email);
		finish();
		expect(await switching).toBe('trip'); // it waited, and the check found a trip
		expect(accounts.activeEmail()).toBe(ALICE.email);
		expect(get(trip.currentTrip)).not.toBeNull();
	});

	it('keeps the new account\'s session when the previous one\'s refresh lands after the switch', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		await accounts.switchAccount(BOB.email);

		account.token.set(tokenFor(1, 'alice-late'));
		expect(get(account.token)).toMatchObject({ userId: 2, refreshToken: 'refresh-2-new' });
		expect(get(accounts.savedAccounts)[1].refreshToken).toBe('refresh-2-new');
	});

	it('checks the new account\'s trip again after a late check of the previous one', async () => {
		const { accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		vi.useFakeTimers();
		try {
			const finish = underWay('statusInFlight', () => {});
			const switching = accounts.switchAccount(BOB.email);
			await vi.advanceTimersByTimeAsync(10_000);
			expect(await switching).toBe('ok');
			expect(mocks.refreshTripStatus).not.toHaveBeenCalled();
			finish();
			await vi.advanceTimersByTimeAsync(0);
			expect(mocks.refreshTripStatus).toHaveBeenCalledOnce();
		} finally {
			vi.useRealTimers();
		}
	});

	it('changes nothing when the rider backs out while it loads', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		expect(await accounts.switchAccount(BOB.email, { wanted: () => false })).toBe('cancelled');
		expect(get(account.token)).toMatchObject({ userId: 1 });
		expect(accounts.activeEmail()).toBe(ALICE.email);
		expect(get(accounts.switchingTo)).toBeNull();
	});

	it('waits for an unlock on its way, and stays on the account whose bike it unlocked', async () => {
		const { account, trip, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		let answer = () => {};
		const request = fallback.unlocking(new Promise<void>(resolve => answer = resolve));
		// as tryStartTrip goes on once VAIMOO accepts the unlock
		void request.then(() => trip.currentTrip.set({ code: '', confirmed: false } as never));
		const switching = accounts.switchAccount(BOB.email);
		await new Promise(resolve => setTimeout(resolve, 20));
		expect(get(accounts.switchingTo)).toBe(BOB.email);
		answer();
		expect(await switching).toBe('trip');
		expect(get(account.token)).toMatchObject({ userId: 1 });
		expect(get(trip.currentTrip)).not.toBeNull();
	});

	it('switches once an unlock on its way was refused, and not at all while it has no answer', async () => {
		const { accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		vi.useFakeTimers();
		try {
			let refuse = (_error: Error) => {};
			fallback.unlocking(new Promise<void>((_resolve, reject) => refuse = reject)).catch(() => {});
			const switching = accounts.switchAccount(BOB.email);
			await vi.advanceTimersByTimeAsync(10_000);
			expect(await switching).toBe('failed');
			expect(accounts.activeEmail()).toBe(ALICE.email);
			const again = accounts.switchAccount(BOB.email);
			await vi.advanceTimersByTimeAsync(100);
			refuse(new Error('refused'));
			await vi.advanceTimersByTimeAsync(100);
			expect(await again).toBe('ok');
		} finally {
			vi.useRealTimers();
		}
	});

	it('waits for every unlock on its way, not only the last one', async () => {
		const { trip, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		let answer = () => {};
		void fallback.unlocking(new Promise<void>(resolve => answer = resolve)).then(() => trip.currentTrip.set({ code: '', confirmed: false } as never));
		fallback.unlocking(Promise.reject(new Error('refused'))).catch(() => {});
		const switching = accounts.switchAccount(BOB.email);
		await new Promise(resolve => setTimeout(resolve, 20));
		answer();
		expect(await switching).toBe('trip');
	});

	it('keeps a bike unlocked meanwhile when adding an account or removing the last one', async () => {
		const { account, trip, accounts } = await setup([ALICE], ALICE);
		mocks.loginWithEmel.mockResolvedValue(session(2, BOB.email));
		const unlock = () => {
			let answer = () => {};
			void fallback.unlocking(new Promise<void>(resolve => answer = resolve)).then(() => trip.currentTrip.set({ code: '', confirmed: false } as never));
			return () => answer();
		};
		let answer = unlock();
		const removing = accounts.removeAccount(ALICE.email);
		await new Promise(resolve => setTimeout(resolve, 20));
		answer();
		expect(await removing).toBe('trip');
		expect(mocks.logOut).not.toHaveBeenCalled();

		trip.currentTrip.set(null);
		answer = unlock();
		const adding = accounts.addAccount(BOB.email, BOB.password);
		await new Promise(resolve => setTimeout(resolve, 20));
		answer();
		expect(await adding).toBe(0);
		expect(get(accounts.savedAccounts).map(a => a.email)).toEqual([ALICE.email, BOB.email]);
		expect(get(account.token)).toMatchObject({ userId: 1 });
		trip.currentTrip.set(null);
	});

	it('removes nothing when a trip shows up while the other accounts turn out rejected', async () => {
		const { trip, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockRejectedValue(new Error('expired'));
		mocks.loginWithEmel.mockImplementation(async () => {
			trip.currentTrip.set({ code: 'alice-trip', confirmed: true } as never);
			throw new InvalidCredentialsError('rejected', null);
		});
		expect(await accounts.removeAccount(ALICE.email)).toBe('trip');
		expect(mocks.logOut).not.toHaveBeenCalled();
		expect(get(accounts.savedAccounts)).toHaveLength(2);
		trip.currentTrip.set(null);
	});

	it('does not log out while a token refresh still has no answer, which could log it back in', async () => {
		const { accounts } = await setup([ALICE], ALICE);
		vi.useFakeTimers();
		try {
			mocks.refreshInFlight = new Promise(() => {});
			const removing = accounts.removeAccount(ALICE.email);
			await vi.advanceTimersByTimeAsync(10_000);
			expect(await removing).toBe('failed');
			expect(mocks.logOut).not.toHaveBeenCalled();
			expect(get(accounts.savedAccounts)).toHaveLength(1);
		} finally {
			vi.useRealTimers();
			mocks.refreshInFlight = null;
		}
	});

	it('logs out only after a token refresh on its way, which would log the account back in', async () => {
		const { account, accounts } = await setup([ALICE], ALICE);
		let answer = () => {};
		mocks.refreshInFlight = new Promise<void>(resolve => answer = resolve).then(() => {
			mocks.refreshInFlight = null;
			account.token.set({ ...get(account.token)!, accessToken: 'late' });
		});
		const removing = accounts.removeAccount(ALICE.email);
		await new Promise(resolve => setTimeout(resolve, 20));
		expect(mocks.logOut).not.toHaveBeenCalled();
		answer();
		expect(await removing).toBe('ok');
		expect(get(account.token)).toBeNull();
	});

	it('stops waiting after ten seconds', async () => {
		const { account, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		vi.useFakeTimers();
		try {
			mocks.refreshInFlight = new Promise(() => {});
			const switching = accounts.switchAccount(BOB.email);
			await vi.advanceTimersByTimeAsync(10_000);
			expect(await switching).toBe('ok');
			expect(get(account.token)).toMatchObject({ userId: 2 });
		} finally {
			vi.useRealTimers();
			mocks.refreshInFlight = null;
		}
	});
});

describe('main account', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	// Gira+ v1.7.1's Preferences keys, wherever these tests run; fork-upstream.test.ts checks the one Gira+ really uses
	const preferencesLogin = () => startupLogin({});

	function storedLogin(main: string | null, last: string | null, tripAccount: string | null = null) {
		mocks.preferences.clear();
		mocks.preferences.set('multi/accounts', JSON.stringify([ALICE, BOB]));
		if (main) mocks.preferences.set('multi/mainAccount', main);
		if (tripAccount) mocks.preferences.set('multi/tripAccount', tripAccount);
		if (last) {
			const lastAccount = [ALICE, BOB].find(saved => saved.email === last)!;
			mocks.preferences.set('email', lastAccount.email);
			mocks.preferences.set('password', lastAccount.password);
		}
	}

	it('points upstream\'s saved login at the main account before it logs in', async () => {
		storedLogin(BOB.email, ALICE.email);
		await accounts.chooseStartupAccount(preferencesLogin());
		expect(mocks.preferences.get('email')).toBe(BOB.email);
		expect(mocks.preferences.get('password')).toBe(BOB.password);
	});

	it('opens on the account whose trip was still running, for that start only', async () => {
		storedLogin(BOB.email, BOB.email, ALICE.email);
		await accounts.chooseStartupAccount(preferencesLogin());
		expect(mocks.preferences.get('email')).toBe(ALICE.email);
		expect(mocks.preferences.has('multi/tripAccount')).toBe(false);
	});

	it('leaves a logged-out app and a missing main account alone', async () => {
		storedLogin(BOB.email, null);
		await accounts.chooseStartupAccount(preferencesLogin());
		expect(mocks.preferences.has('email')).toBe(false);
		storedLogin(null, ALICE.email);
		await accounts.chooseStartupAccount(preferencesLogin());
		expect(mocks.preferences.get('email')).toBe(ALICE.email);
	});

	it('goes through the login storage it is given, and only reads it when there is an account to open on', async () => {
		storedLogin(BOB.email, null);
		const gira = { read: vi.fn(async () => ALICE.email), write: vi.fn(async () => {}) };
		await accounts.chooseStartupAccount(gira);
		expect(gira.write).toHaveBeenCalledWith(expect.objectContaining({ email: BOB.email, password: BOB.password }));
		storedLogin(null, null);
		gira.read.mockClear();
		gira.write.mockClear();
		await accounts.chooseStartupAccount(gira);
		expect(gira.read).not.toHaveBeenCalled();
		expect(gira.write).not.toHaveBeenCalled();
	});

	it('is saved, and forgotten with its account', async () => {
		const { accounts } = await setup([ALICE, BOB], ALICE);
		accounts.mainAccount.set(BOB.email);
		await Promise.resolve();
		expect(mocks.preferences.get('multi/mainAccount')).toBe(BOB.email);
		expect(await accounts.removeAccount(BOB.email)).toBe('ok');
		expect(get(accounts.mainAccount)).toBeNull();
		expect(mocks.preferences.has('multi/mainAccount')).toBe(false);
	});
});

describe('the account with a running trip', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.refreshInFlight = null;
		mocks.statusInFlight = null;
	});
	afterEach(() => ghost.ghostTripReset());

	const running = { code: '42', confirmed: true, finished: false } as never;

	it('is remembered while the trip runs and forgotten when it ends', async () => {
		const { trip } = await setup([ALICE, BOB], ALICE);
		trip.currentTrip.set(running);
		expect(mocks.preferences.get('multi/tripAccount')).toBe(ALICE.email);
		trip.currentTrip.set(null);
		expect(mocks.preferences.has('multi/tripAccount')).toBe(false);
	});

	it('is kept when switching away, since the trip goes on', async () => {
		const { trip, accounts } = await setup([ALICE, BOB], ALICE);
		mocks.refreshVaimooSession.mockResolvedValue(session(2, BOB.email));
		trip.currentTrip.set(running);
		expect(await accounts.switchAccount(BOB.email)).toBe('ok');
		expect(mocks.preferences.get('multi/tripAccount')).toBe(ALICE.email);
	});

	it('is forgotten once the bike is docked, ghost trip or not', async () => {
		const { trip } = await setup([ALICE, BOB], ALICE);
		trip.currentTrip.set(running);
		ghost.ghostTripSignal('42', 0);
		expect(mocks.preferences.has('multi/tripAccount')).toBe(false);
		trip.currentTrip.set({ code: '42', confirmed: true, finished: false } as never);
		expect(mocks.preferences.has('multi/tripAccount')).toBe(false);
	});
});
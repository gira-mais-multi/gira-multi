// Gira+ Multi: answers for an account that was switched away from while they were on their way
import { get } from 'svelte/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ snapshot: vi.fn(), trip: vi.fn(), history: vi.fn(), user: vi.fn() }));
vi.mock('$lib/gira-api/backend-sync', () => ({ startBackendSync: vi.fn(), stopBackendSync: vi.fn() }));
vi.mock('$lib/gira-api/api', () => ({ getAccountSnapshot: api.snapshot, getActiveTrip: api.trip, getTripHistory: api.history, knownErrorCodes: {}, knownErrors: {}, quickStartBike: vi.fn() }));
vi.mock('$lib/error-reporting', () => ({ reportApiError: vi.fn() }));
vi.mock('$lib/vaimoo-api/client', async importOriginal => ({ ...await importOriginal<object>(), getVaimooUser: api.user }));

import { accountInfo, refreshAccountInfo, token, updateUserInfo, user } from '$lib/account';
import { currentTrip, recoverRecentTripRating, refreshTripStatus, tripRating } from '$lib/trip';

const tokenFor = (userId: number) => ({ accessToken: 'a', refreshToken: 'r', expiration: Date.now() + 900_000, userId, tenantId: 't' });
/** An answer that arrives only once the account has changed. */
const late = (value: unknown) => async () => {
	await Promise.resolve();
	token.set(tokenFor(2));
	return value;
};

describe('late answers for the previous account', () => {
	beforeEach(() => {
		token.set(tokenFor(1));
		accountInfo.set({ balance: 5, subscription: null });
		user.set({ email: 'bob@example.com', name: 'Bob' });
		currentTrip.set(null);
		tripRating.set({ currentRating: null });
	});

	it('leave the new account\'s balance, name, trip and rating alone', async () => {
		api.snapshot.mockImplementation(late({ balance: -20, subscription: null }));
		await refreshAccountInfo();
		expect(get(accountInfo)?.balance).toBe(5);

		token.set(tokenFor(1));
		api.user.mockImplementation(late({ email: 'alice@example.com', firstName: 'Alice' }));
		await updateUserInfo();
		expect(get(user)?.name).toBe('Bob');

		token.set(tokenFor(1));
		api.trip.mockImplementation(late({ id: 'alice-trip', bikeId: 'E1', bikeState: null, startedAt: new Date }));
		expect(await refreshTripStatus('test')).toBeNull();
		expect(get(currentTrip)).toBeNull();

		token.set(tokenFor(1));
		api.history.mockImplementation(late([{ id: '9', bikeId: 'E1', startedAt: new Date, endedAt: new Date }]));
		await recoverRecentTripRating();
		expect(get(tripRating).currentRating).toBeNull();
	});

	it('are used while the account is the same', async () => {
		api.snapshot.mockResolvedValue({ balance: 7, subscription: null });
		await refreshAccountInfo();
		expect(get(accountInfo)?.balance).toBe(7);
		api.trip.mockResolvedValue({ id: 'T1', bikeId: 'E1', bikeState: null, startedAt: new Date });
		await refreshTripStatus('test');
		expect(get(currentTrip)?.code).toBe('T1');
		token.set(null);
	});
});
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));

import { loadTableData } from '#lib/components/ModelTable/handler.js';
import { m } from '#paraglide/messages.js';
import { whyNoTable } from './signInAgain.js';
import { TIME_TO_READ } from './refusals.js';

const table = async (onError = vi.fn()) => {
	const state = { offset: 0, rowsPerPage: 10, setTotalRows: vi.fn() } as never;
	await loadTableData({ state, URLModel: 'assets', endpoint: '/assets', onError });
	return onError;
};
/** What the server says to a table, and to the page that needs a session. */
const answer = (status: number, session: 'ended' | 'lasts' | 'unknown') =>
	vi.stubGlobal('fetch', async (address: string) => {
		if (address !== '/my-profile') return Response.json({ count: 0, results: [] }, { status });
		if (session === 'unknown') throw new TypeError('Failed to fetch');
		return session === 'ended' ? { type: 'opaqueredirect' } : new Response('<!doctype html>');
	});

beforeEach(() => {
	goto.mockReset();
	goto.mockImplementation(async (address: string) => history.replaceState(null, '', address));
	history.replaceState(null, '', '/assets?folder=1');
});
afterEach(() => vi.unstubAllGlobals());

it('leads to the sign-in once for all tables of a page, without an error message', async () => {
	answer(401, 'ended');
	for (const onError of await Promise.all([table(), table()]))
		expect(onError).not.toHaveBeenCalled();
	expect(goto).toHaveBeenCalledExactlyOnceWith('/login?next=%2Fassets%3Ffolder%3D1');
});

it('says how to go on when somebody stays because of unsaved entries', async () => {
	answer(401, 'ended');
	goto.mockImplementation(async () => {});
	const onError = await table();
	expect(onError).toHaveBeenCalledOnce();
	expect(whyNoTable(onError.mock.calls[0][0])).toEqual({
		message: m.forkWorkSignedOut(),
		timeout: TIME_TO_READ
	});
});

it('shows the error and stays while the session lasts, or when nobody knows', async () => {
	for (const [status, session] of [
		[401, 'lasts'],
		[401, 'unknown'],
		[503, 'ended']
	] as const) {
		answer(status, session);
		const onError = await table();
		expect(onError).toHaveBeenCalledOnce();
		expect(whyNoTable(onError.mock.calls[0][0])).toEqual({ message: m.anErrorOccurred() });
	}
	expect(goto).not.toHaveBeenCalled();
});

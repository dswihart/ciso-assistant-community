import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Saver, type Change } from './saver.svelte';
import { hasTyped, watchTyping } from './typed';

vi.mock('#paraglide/messages.js', () => ({
	m: {
		forkWorkSignedOut: () => 'signed out',
		forkWorkNoConnection: () => 'no connection',
		forkWorkServerProblem: () => 'server problem'
	}
}));
vi.mock('#lib/utils/i18n.js', () => ({ safeTranslate: (text: string) => text }));

const answer = (status: number, body: unknown = {}) =>
	new Response(JSON.stringify({ type: 'success', status: 200, data: { status, body } }));
const change = (values: Record<string, unknown>, more: Partial<Change> = {}): Change => ({
	id: 'one',
	field: Object.keys(values)[0],
	label: 'One',
	action: '?/save',
	values,
	...more
});

describe('Saver', () => {
	const server = vi.fn<typeof fetch>();
	const sent = () => server.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
	let saver: Saver;

	beforeEach(() => {
		server.mockReset().mockImplementation(async () => answer(200));
		vi.stubGlobal('fetch', server);
		saver = new Saver();
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('keeps nothing after a good save', async () => {
		const saved = vi.fn();
		expect(await saver.save(change({ result: 'compliant' }, { saved }))).toBe(true);
		expect([saver.unsaved, saver.savedOnce, saved.mock.calls.length]).toEqual([false, true, 1]);
	});

	it('says that a typed text is stored, also one of several answers, and only after a good save', async () => {
		const stop = watchTyping();
		const field = document.body.appendChild(document.createElement('textarea'));
		field.focus();
		field.value = 'Seen on site';
		server.mockResolvedValueOnce(answer(400));
		await saver.save(change({ answers: { q: 'Seen on site' } }));
		expect(hasTyped()).toBe(true);
		await saver.retry();
		expect(hasTyped()).toBe(false);
		field.remove();
		stop();
	});

	// The answer to a refused save is HTTP 200 as well.
	it('sees a refusal inside a successful answer', async () => {
		server.mockResolvedValue(answer(400, { result: ['not with this verdict'] }));
		expect(await saver.save(change({ result: 'compliant' }))).toBe(false);
		expect(saver.failed.map((item) => item.reason)).toEqual(['not with this verdict']);
		expect(saver.unsaved).toBe(true);
	});

	it.each([
		['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
		['server problem', async () => answer(500, { detail: 'trace' })],
		['server problem', async () => new Response('<html>Bad gateway</html>', { status: 502 })],
		[
			'signed out',
			async () =>
				new Response(JSON.stringify({ type: 'redirect', status: 302, location: '/login' }))
		]
	])('says "%s"', async (reason, reply) => {
		server.mockImplementation(reply);
		await saver.save(change({ result: 'compliant' }));
		expect(saver.failed.map((item) => item.reason)).toEqual([reason]);
	});

	it('sends again what failed', async () => {
		server.mockRejectedValueOnce(new TypeError()).mockRejectedValueOnce(new TypeError());
		await Promise.all([saver.save(change({ result: 'a' })), saver.save(change({ note: 'b' }))]);
		expect(saver.failed).toHaveLength(2);
		expect(await saver.retry()).toBe(true);
		expect(sent().slice(2)).toEqual([{ result: 'a' }, { note: 'b' }]);
	});

	it('saves one record in order, and drops what a newer change replaced', async () => {
		const results = await Promise.all(
			['a', 'b', 'c'].map((v) => saver.save(change({ result: v })))
		);
		expect(sent().at(-1)).toEqual({ result: 'c' });
		expect(sent()).not.toContainEqual({ result: 'b' });
		expect(results).toEqual([false, false, true]);
	});

	it('undo goes back to what the server has', async () => {
		server.mockRejectedValue(new TypeError());
		const shown: string[] = [];
		await saver.save(change({ result: 'b' }, { undo: () => shown.push('stored') }));
		await saver.save(change({ result: 'c' }, { undo: () => shown.push('b, never stored') }));
		saver.undo(saver.failed[0].key);
		expect([shown, saver.unsaved]).toEqual([['stored'], false]);
	});

	it('waits while somebody types, and sends the last text once', async () => {
		vi.useFakeTimers();
		saver.later(change({ note: 'l' }), 500);
		await vi.advanceTimersByTimeAsync(300);
		saver.later(change({ note: 'last' }), 500);
		expect(saver.unsaved).toBe(true);
		await vi.advanceTimersByTimeAsync(500);
		expect(sent()).toEqual([{ note: 'last' }]);
	});

	it('settle sends what still waits, and does not wait for ever', async () => {
		saver.later(change({ note: 'last words' }), 60_000);
		await saver.settle();
		expect([sent(), saver.unsaved]).toEqual([[{ note: 'last words' }], false]);
		server.mockImplementation(() => new Promise(() => {}));
		saver.save(change({ note: 'stuck' }));
		await saver.settle(20);
		expect(saver.unsaved).toBe(true);
	});

	it('an undo that the person refused changes nothing', async () => {
		server.mockRejectedValue(new TypeError());
		await saver.save(change({ result: 'b' }, { undo: () => false }));
		saver.undo(saver.failed[0].key);
		expect(saver.failed).toHaveLength(1);
	});

	it('does not wait for a slow save when the page is closing', async () => {
		server.mockImplementation(() => new Promise(() => {}));
		saver.save(change({ result: 'a' }));
		saver.save(change({ note: 'queued' }));
		saver.later(change({ status: 'typing' }), 60_000);
		await Promise.resolve();
		expect(sent()).toHaveLength(1);
		saver.flush(true);
		await new Promise((done) => setTimeout(done));
		expect(sent().slice(1)).toEqual([{ note: 'queued' }, { status: 'typing' }]);
		expect(server.mock.calls.map(([, init]) => init?.keepalive)).toEqual([false, true, true]);
	});

	it('puts unsaved values back on loaded records, and restores the stored ones', async () => {
		const load = () => [
			{ id: 'one', result: 'stored', note: 'old', answers: { q1: 'a', q2: 'b' } }
		];
		saver.loaded(load());
		await saver.save(change({ note: 'saved' }));
		server.mockRejectedValue(new TypeError());
		await saver.save(change({ result: 'new' }));
		await saver.save(change({ answers: { q1: 'x', q3: 'y' } }));
		const [record] = saver.loaded(load());
		expect(record).toMatchObject({ result: 'new', answers: { q1: 'x', q2: 'b', q3: 'y' } });
		saver.restore(record, { result: 'new' });
		saver.restore(record, { answers: { q1: 'x', q3: 'y' } });
		expect(record).toMatchObject({ result: 'stored', answers: { q1: 'a', q2: 'b', q3: null } });
	});

	it('restores to what was saved in the meantime, not to what was loaded', async () => {
		const [record] = saver.loaded([{ id: 'one', result: 'loaded' }]);
		await saver.save(change({ result: 'saved' }));
		saver.restore(record, { result: 'refused' });
		expect(record.result).toBe('saved');
	});
});

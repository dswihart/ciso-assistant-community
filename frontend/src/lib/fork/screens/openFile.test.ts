import { beforeEach, expect, it, vi } from 'vitest';

type Way = { to: { url: URL } | null };
const { ways, goto, page } = vi.hoisted(() => ({
	ways: [] as ((way: Way) => Promise<void>)[],
	goto: vi.fn(async (_address: string, _options: object) => {}),
	page: { error: null as unknown }
}));
vi.mock('$app/navigation', () => ({
	afterNavigate: (way: (way: Way) => Promise<void>) => ways.push(way),
	goto
}));
vi.mock('$app/state', () => ({ page }));

import { openFileAfterSignIn } from './openFile.js';

const assign = vi.fn();
const mark = '#file=' + encodeURIComponent('/assets/export');
const comes = (path: string) => ways[0]({ to: { url: new URL(path, 'https://localhost') } });

beforeEach(() => {
	ways.length = 0;
	goto.mockClear();
	assign.mockReset();
	page.error = null;
	vi.stubGlobal('location', { assign });
	openFileAfterSignIn();
});

it('opens the file once, after the app has forgotten its address', async () => {
	assign.mockImplementation(() => expect(goto).toHaveBeenCalledOnce());
	await comes('/assets?a=1' + mark);
	expect(goto).toHaveBeenCalledWith('/assets?a=1', { replace: true, reset: false });
	expect(assign).toHaveBeenCalledExactlyOnceWith('https://localhost/assets/export');
	// A table wrote its filter into the address at the same moment.
	await comes('/assets?a=2' + mark);
	expect(goto).toHaveBeenLastCalledWith('/assets?a=2', { replace: true, reset: false });
	expect(assign).toHaveBeenCalledOnce();
});

it('opens nothing from any other address, and nothing when the page could not be opened', async () => {
	await comes('/assets');
	await comes('/assets#file=' + encodeURIComponent('https://elsewhere.example/assets/export'));
	page.error = { message: 'Not found' };
	await comes('/assets' + mark);
	expect(goto).not.toHaveBeenCalled();
	expect(assign).not.toHaveBeenCalled();
});

import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Way = { cancel: () => void; type: string; to: { url: URL } };
const { ways, goto } = vi.hoisted(() => ({
	ways: [] as ((way: Way) => void)[],
	goto: vi.fn()
}));
vi.mock('$app/navigation', () => ({
	beforeNavigate: (way: (typeof ways)[number]) => ways.push(way),
	goto
}));

import { askBeforeLeaving } from '#lib/fork/work/leaving.js';
import { askForTypedText, leadToSignIn } from './signInAgain.js';

const ask = vi.fn();
let layout: Record<string, unknown>;
/** The outermost layout, and a part of the page with work of its own. */
const open = (unsaved?: () => boolean, settle?: () => Promise<void>) => {
	layout = mount(
		() => {
			askForTypedText();
			if (unsaved) askBeforeLeaving({ unsaved, settle, dropped: () => {} });
			return {};
		},
		{ target: document.body }
	);
	flushSync();
};
const field = (html: string) => {
	document.body.insertAdjacentHTML('beforeend', html);
	return document.body.lastElementChild!.querySelector<HTMLInputElement>('input, textarea')!;
};
const type = (element: HTMLInputElement, text: string) => {
	element.focus();
	element.value = text;
	element.dispatchEvent(new Event('input', { bubbles: true }));
};
/** A table leads to the sign-in. SvelteKit calls every part, also after one of them has said no. */
const leaves = leadToSignIn;

beforeEach(() => {
	ways.length = 0;
	ask.mockReset().mockReturnValue(false);
	vi.stubGlobal('confirm', ask);
	vi.stubGlobal('fetch', async () => ({ type: 'opaqueredirect' }));
	history.replaceState(null, '', '/entities/1');
	goto.mockReset().mockImplementation(async (address: string) => {
		await Promise.resolve();
		const cancel = vi.fn();
		const url = new URL(address, location.href);
		for (const way of ways) way({ cancel, type: 'goto', to: { url } });
		if (!cancel.mock.calls.length) history.replaceState(null, '', address);
	});
});
afterEach(async () => {
	await unmount(layout);
	document.body.innerHTML = '';
	vi.unstubAllGlobals();
});

it('asks once before typed text is lost in a field that no part of the page asks for', async () => {
	open();
	const note = field('<label><input class="input"></label>');
	type(note, 'Unsent words');
	expect(await leaves()).toBe(false);
	expect(ask).toHaveBeenCalledOnce();
	expect([location.pathname, note.value]).toEqual(['/entities/1', 'Unsent words']);
	ask.mockReturnValue(true);
	expect(await leaves()).toBe(true);
	expect(ask).toHaveBeenCalledTimes(2);
	expect(window.confirm).toBe(ask);
});

it('does not ask for a field with its old text, a search, a filter or a list of choices', async () => {
	open();
	const old = field('<p><textarea></textarea></p>');
	old.value = 'Old words';
	type(old, 'Other words');
	type(old, 'Old words');
	for (const kind of ['type="search"', 'role="searchbox"', 'role="combobox"'])
		type(field(`<p><input ${kind}></p>`), 'Words');
	type(field('<p data-scope="popover"><input type="date"></p>'), '2026-12-01');
	expect(await leaves()).toBe(true);
	expect(ask).not.toHaveBeenCalled();
});

it('asks once although a part of the page asks as well, and the answer counts for both', async () => {
	open(() => true);
	type(field('<p><input></p>'), 'Words');
	expect(await leaves()).toBe(false);
	expect(ask).toHaveBeenCalledOnce();
	ask.mockClear().mockReturnValue(true);
	expect(await leaves()).toBe(true);
	expect(ask).toHaveBeenCalledOnce();
});

it('asks once for a part that first tries to save', async () => {
	open(
		() => true,
		async () => {}
	);
	type(field('<p><input></p>'), 'Words');
	expect(await leaves()).toBe(false);
	await vi.waitFor(() => expect(ask).toHaveBeenCalled());
	expect(ask).toHaveBeenCalledOnce();
});

it('leaves every other way out of a page as it is', () => {
	open();
	type(field('<p><input></p>'), 'Words');
	const cancel = vi.fn();
	ways[0]({ cancel, type: 'link', to: { url: new URL('http://x/login') } });
	expect(ask).not.toHaveBeenCalled();
	expect(cancel).not.toHaveBeenCalled();
});

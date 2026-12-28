import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Way = {
	cancel: () => void;
	type: string;
	from: { url: URL };
	to: { url: URL } | null;
};
const { ways, goto } = vi.hoisted(() => ({
	ways: [] as ((way: Way) => void)[],
	goto: vi.fn()
}));
vi.mock('$app/navigation', () => ({
	beforeNavigate: (way: (typeof ways)[number]) => ways.push(way),
	goto
}));

import { m } from '#paraglide/messages.js';
import { askBeforeLeaving, hasSaidLeave } from '#lib/fork/work/leaving.js';
import { areStored } from '#lib/fork/work/typed.js';
import { askForTypedText, leadToSignIn, whyNoTable } from './signInAgain.js';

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
const leaves = () =>
	leadToSignIn().catch((error) => {
		expect(whyNoTable(error).message).toBe(m.forkWorkSignedOut());
		return false;
	});
/** Every other way out, such as a link. Returns whether the page is left. */
const goes = async (address: string | null, type = 'link', more: object = {}) => {
	// The last answer counts only until now.
	await Promise.resolve();
	const cancel = vi.fn();
	const from = { url: new URL(location.href) };
	const to = address === null ? null : { url: new URL(address, location.href) };
	// The window has the new address before anybody is asked.
	if (type === 'popstate') history.replaceState(null, '', address);
	for (const way of ways) way({ cancel, type, from, to, ...more });
	history.replaceState(null, '', from.url);
	return !cancel.mock.calls.length;
};
const card = (fields: string, name = 'tier-card') =>
	field(`<div data-testid="${name}">${fields}</div>`);
const choose = (list: HTMLSelectElement, value: string) => {
	list.dispatchEvent(new Event('pointerdown', { bubbles: true }));
	list.value = value;
};
const LIST = '<select><option value="">--</option><option value="1">High</option></select>';

beforeEach(() => {
	ways.length = 0;
	ask.mockReset().mockReturnValue(false);
	vi.stubGlobal('confirm', ask);
	vi.stubGlobal('fetch', async () => ({ type: 'opaqueredirect' }));
	history.replaceState(null, '', '/entities/1');
	goto.mockReset().mockImplementation(async (address: string) => {
		await Promise.resolve();
		const cancel = vi.fn();
		const from = { url: new URL(location.href) };
		const to = { url: new URL(address, location.href) };
		for (const way of ways) way({ cancel, type: 'goto', from, to });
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

it('leaves every other way out of a page as it is for a field outside of the small cards', () => {
	open();
	type(field('<p><input></p>'), 'Words');
	const cancel = vi.fn();
	const from = { url: new URL(location.href) };
	ways[0]({ cancel, type: 'link', from, to: { url: new URL('http://x/login') } });
	expect(ask).not.toHaveBeenCalled();
	expect(cancel).not.toHaveBeenCalled();
});

it.each(['tier-card', 'dpia-screening-card', 'commitment-panel', 'record-value-strip'])(
	'asks once before a link, the way back or a new load drops the note in the card %s',
	async (name) => {
		open();
		const note = card('<input>', name);
		note.focus();
		expect(await goes('/assets')).toBe(true);
		type(note, 'Unsent words');
		expect(await goes('/assets')).toBe(false);
		expect(await goes('/entities/2', 'popstate')).toBe(false);
		expect(ask.mock.calls).toEqual([[m.forkWorkLeave()], [m.forkWorkLeave()]]);
		// The browser asks by itself.
		expect(await goes(null, 'leave', { willUnload: true })).toBe(false);
		expect(ask).toHaveBeenCalledTimes(2);
		// Another tab or filter of the same page.
		expect(await goes('/entities/1?tab=2')).toBe(true);
		expect(await goes('/entities/2', 'goto', { shallow: true })).toBe(true);
		expect(ask).toHaveBeenCalledTimes(2);
		ask.mockReturnValue(true);
		expect(await goes('/assets')).toBe(true);
	}
);

it('asks for a value that was only chosen in the list of a card, on every way out', async () => {
	open();
	card('<input>' + LIST);
	const list = document.querySelector('select')!;
	choose(list, '1');
	expect(await goes('/assets')).toBe(false);
	expect(await leaves()).toBe(false);
	expect(ask).toHaveBeenCalledTimes(2);
	choose(list, '');
	expect([await goes('/assets'), await leaves()]).toEqual([true, true]);
	expect(ask).toHaveBeenCalledTimes(2);
});

it('does not ask for a list outside of the cards, which can be a filter', async () => {
	open();
	field(`<p><input>${LIST}</p>`);
	choose(document.querySelector('select')!, '1');
	expect(await leaves()).toBe(true);
	expect(ask).not.toHaveBeenCalled();
});

it('asks once for a card and a form or a comment together', async () => {
	open(
		() => true,
		async () => {}
	);
	type(card('<input>'), 'Words');
	ask.mockReturnValue(true);
	await goto('/assets');
	await vi.waitFor(() => expect(location.pathname).toBe('/assets'));
	expect(ask).toHaveBeenCalledOnce();
	await vi.waitFor(() => expect(hasSaidLeave()).toBe(false));
});

it('hands every other question on, also two at once', () => {
	open();
	expect([window.confirm('Delete it?'), window.confirm('Delete it?')]).toEqual([false, false]);
	expect(ask).toHaveBeenCalledTimes(2);
});

it('does not ask for a text that the server has and that still stands in its field', async () => {
	open();
	const form = document.body.appendChild(document.createElement('form'));
	form.innerHTML = '<input><textarea></textarea><input type="number">';
	const [name, more, days] = [...form.children] as HTMLInputElement[];
	type(name, 'Name');
	type(more, 'Words');
	type(days, '3');
	// The person went on writing while it was saved.
	type(more, 'Words and more');
	areStored(['Name', 'Words', 3, null]);
	expect(await leaves()).toBe(false);
	areStored(['Words and more'], document.createElement('form'));
	expect(await leaves()).toBe(false);
	areStored(['Words and more'], form);
	expect(await leaves()).toBe(true);
	expect(ask).toHaveBeenCalledTimes(2);
});

it('does not guess which of two fields with the same text was stored', async () => {
	open();
	type(field('<p><input></p>'), 'Same');
	type(field('<p><input></p>'), 'Same');
	areStored(['Same']);
	expect(await leaves()).toBe(false);
});

import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { ways } = vi.hoisted(() => ({ ways: [] as ((way: unknown) => void)[] }));
vi.mock('$app/navigation', () => ({
	beforeNavigate: (way: (typeof ways)[number]) => ways.push(way),
	goto: vi.fn()
}));
vi.mock('$app/state', () => ({ page: { data: { user: { id: 'me' } } } }));
vi.mock('#lib/components/Modals/stores.js', () => ({ getModalStore: () => ({}) }));

import CommentsPanel from '#lib/components/CommentsPanel/CommentsPanel.svelte';

const OLD = {
	id: 'c1',
	body: 'Old words',
	is_active: true,
	author: { id: 'me', first_name: 'A', last_name: 'B' },
	created_at: '2026-12-01T10:00:00Z'
};
let panel: Record<string, unknown>;
const props = $state({ parentType: 'applied_control' as const, parentId: 'p1' });
const ask = vi.fn();
/** Whether somebody who wants to leave stays, because the answer to the question is no. */
const stays = () => {
	const cancel = vi.fn();
	ways[0]({ cancel, type: 'goto', to: { url: new URL('http://x/login') } });
	return cancel.mock.calls.length > 0;
};
const write = (field: HTMLTextAreaElement, text: string) => {
	field.value = text;
	field.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
};
const settle = async () => {
	for (let i = 0; i < 20; i++) await tick();
	flushSync();
};

beforeEach(async () => {
	ways.length = 0;
	ask.mockReset().mockReturnValue(false);
	vi.stubGlobal('confirm', ask);
	vi.stubGlobal('fetch', async () => Response.json({ count: 1, next: null, results: [OLD] }));
	props.parentId = 'p1';
	panel = mount(CommentsPanel, { target: document.body, props });
	await vi.waitFor(() => expect(document.body.textContent).toContain('1'));
	document.querySelector<HTMLButtonElement>('button')!.click();
	await settle();
});
afterEach(async () => {
	await unmount(panel);
	document.body.innerHTML = '';
	vi.unstubAllGlobals();
});

it('asks before a comment is lost that was not sent, and not without one', async () => {
	expect(stays()).toBe(false);
	const composer = [...document.querySelectorAll('textarea')].at(-1)!;
	write(composer, 'New words');
	expect(stays()).toBe(true);
	expect(composer.value).toBe('New words');
});

it('keeps a comment until another record is shown, because a form can still stop the way out', async () => {
	const composer = [...document.querySelectorAll('textarea')].at(-1)!;
	write(composer, 'New words');
	ask.mockReturnValue(true);
	expect(stays()).toBe(false);
	await settle();
	expect(composer.value).toBe('New words');
	props.parentId = 'p2';
	await settle();
	expect([...document.querySelectorAll('textarea')].at(-1)!.value).toBe('');
	expect(stays()).toBe(false);
	expect(ask).toHaveBeenCalledOnce();
});

it('asks before a change of a comment is lost, and not when nothing was changed', async () => {
	await vi.waitFor(() => expect(document.querySelector('.fa-pen')).not.toBeNull());
	document.querySelector('.fa-pen')!.closest('button')!.click();
	await settle();
	expect(stays()).toBe(false);
	write(document.querySelector('textarea')!, 'Other words');
	expect(stays()).toBe(true);
});

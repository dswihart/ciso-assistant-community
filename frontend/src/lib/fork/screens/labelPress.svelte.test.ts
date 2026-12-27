import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AutocompleteSelect from '#lib/components/Forms/AutocompleteSelect.svelte';

const required = vi.hoisted(() => ({ now: false }));

vi.hoisted(() => {
	window.matchMedia ??= ((query: string) => ({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {}
	})) as unknown as typeof window.matchMedia;
});
// The generated translations are tens of MB.
vi.mock('#paraglide/messages.js', () => {
	const messages: object = new Proxy(
		{},
		{
			has: (_, key) => typeof key === 'string' && key !== 'then',
			get: (_, key) =>
				typeof key !== 'string' || key === 'then' ? undefined : key === 'm' ? messages : () => key
		}
	);
	return messages;
});
vi.mock('sveltekit-superforms', async () => {
	const { writable } = await import('svelte/store');
	return {
		formFieldProxy: () => ({
			value: writable(['a', 'b']),
			errors: writable(undefined),
			constraints: writable({ required: required.now })
		})
	};
});

const field = () => screen.getByRole('combobox');
const label = () => screen.getByText('Vulnerabilities');
const open = () => field().getAttribute('aria-expanded');
const settle = async () => {
	await new Promise((done) => setTimeout(done));
	await tick();
};
/** A click on a label gives the focus to its field. A browser does that, jsdom does not. */
const click = async () => {
	if (await fireEvent.click(label())) field().focus();
};
/** A mouse: the press takes the focus from the field, then the click arrives. */
const press = async () => {
	await fireEvent.pointerDown(label());
	(document.activeElement as HTMLElement | null)?.blur();
	await fireEvent.pointerUp(label());
	await click();
	await settle();
};

describe.each([false, true])('the label of a select field, required: %s', (now) => {
	beforeEach(async () => {
		required.now = now;
		render(AutocompleteSelect, {
			form: { submit: vi.fn() } as any,
			field: 'vulnerabilities',
			label: 'Vulnerabilities',
			multiple: true,
			options: ['a', 'b', 'c'].map((value) => ({ value, label: value }))
		});
		await settle();
	});

	it('opens a list that is closed', async () => {
		expect(open()).toBe('false');
		await press();
		expect(document.activeElement).toBe(field());
		expect(open()).toBe('true');
	});

	it('closes a list that is open, and opens it again', async () => {
		field().focus();
		await settle();
		expect(open()).toBe('true');
		await press();
		expect(open()).toBe('false');
		await press();
		expect(open()).toBe('true');
	});

	it('closes it without a press too, as a screen reader clicks', async () => {
		field().focus();
		await settle();
		await click();
		await settle();
		expect(open()).toBe('false');
	});

	it('forgets a press that did not end on the label', async () => {
		field().focus();
		await settle();
		await fireEvent.pointerDown(label());
		await fireEvent.click(document.body);
		await settle();
		expect(open()).toBe('false');
		await press();
		expect(open()).toBe('true');
	});
});

it('leaves the focus in a field that has no entry, so no list to close', async () => {
	required.now = false;
	vi.spyOn(console, 'error').mockImplementation(() => {});
	render(AutocompleteSelect, {
		form: { submit: vi.fn() } as any,
		field: 'vulnerabilities',
		label: 'Vulnerabilities',
		multiple: true,
		options: []
	});
	await settle();
	field().focus();
	await settle();
	expect(open()).toBe('true');
	expect(document.querySelector('ul.options > li')).toBeNull();
	await press();
	expect(document.activeElement).toBe(field());
	await click();
	await settle();
	expect(document.activeElement).toBe(field());
});

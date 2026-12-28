import { fireEvent, render, screen } from '@testing-library/svelte';
import { get, writable } from 'svelte/store';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import SavedVersion from './SavedVersion.svelte';
import { hasTyped, watchTyping } from '#lib/fork/work/typed.js';
import { CHANGED, VERSION } from './fields';

// As in SvelteKit: a new value of one of these is noticed.
vi.mock('$app/state', () => {
	class Page {
		data = $state.raw({});
		form = $state.raw(null);
		status = $state.raw(200);
	}
	return { page: new Page() };
});

const ID = '11111111-1111-4111-8111-111111111111';
const LOADED = { name: 'Fire', status: 'open', secret: null };

function setUp(loaded: object = LOADED, version: string | undefined = 'first') {
	const form = writable<any>({ ...loaded });
	const message = writable<any>(undefined);
	const superform = {
		form,
		message,
		tainted: writable({}),
		formId: writable('f'),
		isTainted: () => false
	};
	page.data = {
		form: { id: 'f', data: { ...loaded }, valid: true },
		saveVersion: version && { id: ID, version }
	} as any;
	const target = document.body.appendChild(document.createElement('form'));
	render(SavedVersion, { target, props: { form: superform as any } });
	const posted = () => {
		const event = new Event('formdata') as any;
		event.formData = new FormData();
		target.dispatchEvent(event);
		const { [CHANGED]: changed, [VERSION]: version } = Object.fromEntries(event.formData) as any;
		return { changed: JSON.parse(changed), version };
	};
	const answer = async (body: any) => {
		const result = { form: { id: 'f', valid: false, message: body } };
		(page as any).form = result;
		(page as any).status = body.status;
		message.set(body);
		await tick();
		await tick();
	};
	return { form, message, posted, target, answer };
}

const panel = () => screen.getByTestId('save-conflict');
// Where the keyboard goes next.
const focused = () => (document.activeElement as HTMLElement)?.dataset.testid;

const change = (field: string, more = {}) => ({
	field,
	sent: true,
	who: 'Marta Two',
	when: '2026-10-01T12:02:00Z',
	stored: 'Hers',
	stored_text: null,
	yours_text: null,
	...more
});
const refused = (...changes: object[]) => ({
	status: 409,
	data: { guard_stale: { version: 'second', changes } }
});

beforeEach(() => {
	page.form = null as any;
	(page as any).status = 200;
});
afterEach(() => (document.body.innerHTML = ''));

// The tags of the backend have a mark for each field.
const TAG = `${ID}.7.assets:old,name:old,status:old`;
const FRESH = `${ID}.9.assets:new,name:new,status:new`;

describe('a dialog that links a new record to the one on the page', () => {
	const settled = async () => {
		await tick();
		await tick();
	};
	async function withLinks(...assets: string[]) {
		const loaded = { ...LOADED, assets };
		const all = setUp(loaded, TAG);
		// As the page does it: the new record goes into the list, and the page is not loaded again.
		const link = async (more = {}, id = 'new') => {
			const linked = {
				field: 'assets',
				ids: [id],
				stored: [...assets, id],
				version: FRESH,
				...more
			};
			(page as any).form = { form: { id: 'dialog', valid: true }, linked };
			all.form.update((now) => ({ ...now, assets: [...now.assets, id] }));
			await settled();
		};
		return { ...all, link };
	}

	it('sends the list when the person takes the new record out again', async () => {
		const { form, posted, link } = await withLinks('a');
		await link();
		expect(posted().changed).toEqual([]);
		form.update((now) => ({ ...now, assets: ['a'] }));
		expect(posted().changed).toEqual(['assets']);
	});

	it('takes over the mark of this list only, so the own link is no change by somebody', async () => {
		const { form, posted, link } = await withLinks('a');
		form.update((now) => ({ ...now, name: 'Typed' }));
		await link();
		form.update((now) => ({ ...now, assets: [...now.assets, 'second'] }));
		expect(posted()).toEqual({
			changed: ['name', 'assets'],
			version: `${ID}.7.assets:new,name:old,status:old`
		});
	});

	it('keeps the old mark when somebody else has changed the list as well', async () => {
		const { posted, link } = await withLinks('a');
		await link({ stored: ['a', 'hers', 'new'] });
		expect(posted().version).toBe(TAG);
	});

	it('still sends a new record that the dialog has not linked', async () => {
		const { posted, link } = await withLinks('a');
		await link({ ids: [], stored: ['a'] });
		expect(posted().changed).toEqual(['assets']);
	});

	it('does not forget the link when a later dialog is refused', async () => {
		const { form, posted, link } = await withLinks('a');
		await link();
		form.update((now) => ({ ...now, assets: ['a'] }));
		(page as any).form = { form: { id: 'dialog', valid: false } };
		await settled();
		expect(posted().changed).toEqual(['assets']);
	});

	it('knows two links that were made one after the other', async () => {
		const { form, posted, link } = await withLinks();
		await link();
		await link({ stored: ['new', 'next'] }, 'next');
		expect(posted().changed).toEqual([]);
		form.update((now) => ({ ...now, assets: ['next'] }));
		expect(posted()).toEqual({
			changed: ['assets'],
			version: `${ID}.7.assets:new,name:old,status:old`
		});
	});

	it('works with one value in place of a list, and without a tag', async () => {
		const { form, posted } = setUp({ ...LOADED, assets: [] }, '');
		(page as any).form = { linked: { field: 'assets', ids: ['new'], stored: ['new'] } };
		form.update((now) => ({ ...now, assets: 'new' }));
		await settled();
		form.update((now) => ({ ...now, assets: null }));
		expect(posted()).toEqual({ changed: ['assets'], version: undefined });
	});

	it('calls a text no longer unsaved that a new load has, and still any other', async () => {
		const { target } = setUp();
		const stop = watchTyping();
		target.insertAdjacentHTML('beforeend', '<input><textarea></textarea>');
		const [name, note] = target.querySelectorAll<HTMLInputElement>('input, textarea');
		name.focus();
		name.value = 'Smoke';
		expect(hasTyped()).toBe(true);
		const load = async () => {
			const data = { ...LOADED, name: 'Smoke' };
			page.data = { form: { id: 'f', data, valid: true } } as any;
			await tick();
			await tick();
		};
		await load();
		expect(hasTyped()).toBe(false);
		note.focus();
		note.value = 'More';
		await load();
		expect(hasTyped()).toBe(true);
		stop();
	});

	it('takes the fields over that a new load and the form agree on', async () => {
		// Suggested controls: the page puts them into the form and is loaded again.
		const { form, posted } = await withLinks('a');
		form.update((now) => ({ ...now, name: 'Typed', assets: ['a', 'new'] }));
		page.data = {
			form: { id: 'f', data: { ...LOADED, status: 'hers', assets: ['a', 'new'] }, valid: true },
			saveVersion: { id: ID, version: FRESH }
		} as any;
		await settled();
		expect(posted()).toEqual({
			changed: ['name'],
			version: `${ID}.7.assets:new,name:old,status:old`
		});
		form.update((now) => ({ ...now, assets: ['a'] }));
		expect(posted().changed).toEqual(['name', 'assets']);
	});
});

describe('SavedVersion', () => {
	it('adds the changed fields and the tag to what is posted', () => {
		const { form, posted } = setUp();
		expect(posted()).toEqual({ changed: [], version: 'first' });
		form.update((now) => ({ ...now, name: 'Flood' }));
		expect(posted()).toEqual({ changed: ['name'], version: 'first' });
	});

	it('shows who changed what, and both values', async () => {
		const { form, message } = setUp();
		form.update((now) => ({ ...now, name: 'Mine' }));
		message.set(refused(change('name')));
		await tick();
		expect(panel().textContent).toContain('Marta Two changed Name on');
		expect(panel().textContent).toMatch(/Stored now:\s+Hers/);
		expect(panel().textContent).toMatch(/Yours:\s+Mine/);
		await tick();
		expect(document.activeElement).toBe(panel());
		expect(screen.getByRole('alert').textContent).toContain('Not saved.');
	});

	it('keeps the old tag until every field is decided', async () => {
		const { form, message, posted } = setUp();
		form.update((now) => ({ ...now, name: 'Mine', status: 'closed' }));
		message.set(refused(change('name'), change('status')));
		await tick();
		await fireEvent.click(screen.getByText('Keep mine: Name'));
		expect(posted().version).toBe('first');
		await fireEvent.click(screen.getByText('Take the stored value: Status'));
		expect(get(form)).toMatchObject({ name: 'Mine', status: 'Hers' });
		expect(posted()).toEqual({ changed: ['name'], version: 'second' });
		expect(screen.getByRole('alert').textContent).toContain('Ready. Press Save again.');
	});

	it('shows a second refusal for a field that is edited after the first one', async () => {
		const { form, message, posted } = setUp();
		form.update((now) => ({ ...now, status: 'closed' }));
		message.set(refused(change('status')));
		await tick();
		await fireEvent.click(screen.getByText('Keep mine: Status'));
		form.update((now) => ({ ...now, name: 'Mine' }));
		expect(posted()).toEqual({ changed: ['name', 'status'], version: 'second' });

		message.set({
			status: 409,
			data: { guard_stale: { version: 'third', changes: [change('name')] } }
		});
		await tick();
		expect(panel().textContent).toContain('Marta Two changed Name on');
		expect(posted().version).toBe('second');
		await fireEvent.click(screen.getByText('Take the stored value: Name'));
		expect(get(form)).toMatchObject({ name: 'Hers', status: 'closed' });
		expect(posted()).toEqual({ changed: ['status'], version: 'third' });
	});

	it('offers no other choice for a field that the person did not send', async () => {
		const { form, message, posted } = setUp();
		message.set(refused(change('name', { sent: false })));
		await tick();
		expect(screen.queryByText('Keep mine: Name')).toBeNull();
		await fireEvent.click(screen.getByText('Take the stored value: Name'));
		expect(get(form).name).toBe('Hers');
		expect(posted()).toEqual({ changed: [], version: 'second' });
	});

	it('does not invent a stored value that is hidden', async () => {
		const { form, message } = setUp();
		form.update((now) => ({ ...now, secret: 'Mine' }));
		const { stored, stored_text, ...hidden } = change('secret') as any;
		message.set(refused(hidden));
		await tick();
		expect(screen.getByText('You may not see the stored value.')).toBeTruthy();
		expect(screen.queryByText(/Take the stored/)).toBeNull();
		await fireEvent.click(screen.getByText(/^Keep mine/));
		expect(get(form).secret).toBe('Mine');
	});

	it('leads the keyboard from field to field, and then to the button that saves', async () => {
		const { form, message, target } = setUp();
		target.requestSubmit = vi.fn();
		form.update((now) => ({ ...now, name: 'Mine', status: 'closed' }));
		message.set(refused(change('name'), change('status')));
		await tick();
		await fireEvent.click(screen.getByText('Keep mine: Name'));
		await tick();
		expect(focused()).toBe('conflict-status');
		await fireEvent.click(screen.getByText('Keep mine: Status'));
		await tick();
		expect(focused()).toBe('save-conflict');
		await fireEvent.click(screen.getByText('Save again'));
		expect(target.requestSubmit).toHaveBeenCalledOnce();
	});

	it('gives back what was typed when the person chooses again', async () => {
		const { form, message, posted } = setUp();
		form.update((now) => ({ ...now, name: 'Mine' }));
		message.set(refused(change('name')));
		await tick();
		await fireEvent.click(screen.getByText('Take the stored value: Name'));
		await tick();
		expect(get(form).name).toBe('Hers');
		await fireEvent.click(screen.getByText('Choose again: Name'));
		await tick();
		expect(get(form).name).toBe('Mine');
		expect(focused()).toBe('conflict-name');
		expect(posted()).toEqual({ changed: ['name'], version: 'first' });
	});

	it('keeps a chosen file and what was typed while the answer was on its way', async () => {
		const { form, posted, answer } = setUp();
		const file = new File(['x'], 'mine.txt');
		form.update((now) => ({ ...now, name: 'Mine', attachment: file }));
		posted();
		form.update((now) => ({ ...now, name: 'Mine and more' }));
		// Superforms puts back what the server has got.
		const back = { ...LOADED, name: 'Mine', attachment: undefined };
		(page as any).form = { form: { id: 'f', valid: false } };
		form.set(back);
		await answer(refused(change('name')));
		expect(get(form)).toMatchObject({ name: 'Mine and more', attachment: file });
		expect(panel().textContent).toContain('Mine and more');
	});

	it('leaves a field alone that the page itself puts back after an answer', async () => {
		const { form, posted, answer } = setUp();
		form.update((now) => ({ ...now, confirm_rescale: true }));
		posted();
		(page as any).form = { form: { id: 'f', valid: false } };
		form.update((now) => ({ ...now, confirm_rescale: false }));
		await answer(refused(change('name')));
		expect(get(form).confirm_rescale).toBe(false);
	});

	it('does not send the fields that others changed when a list drops what it does not know', async () => {
		const { form, message, posted } = setUp();
		form.update((now) => ({ ...now, assets: ['a'] }));
		message.set(refused(change('assets', { stored: ['a', 'new'], stored_text: 'A, New' })));
		await tick();
		const stop = form.subscribe((now) => {
			if (now.assets.includes('new')) form.update((all) => ({ ...all, assets: ['a'] }));
		});
		await fireEvent.click(screen.getByText('Take the stored value: Assets'));
		await tick();
		await tick();
		stop();
		expect(get(form).assets).toEqual(['a']);
		expect(posted()).toEqual({ changed: [], version: 'second' });
	});

	it('puts a chosen file aside only when the person says so', async () => {
		const { form, message } = setUp();
		const file = new File(['x'], 'mine.txt');
		form.update((now) => ({ ...now, attachment: file }));
		message.set(refused(change('attachment', { sent: false, stored: 'hers.txt' })));
		await tick();
		expect(panel().textContent).toMatch(/Yours:\s+mine.txt/);
		await fireEvent.click(screen.getByText('Take the stored value: Attachment'));
		expect(get(form).attachment).toBeUndefined();
		await fireEvent.click(await screen.findByText('Choose again: Attachment'));
		expect(get(form).attachment).toBe(file);
	});

	it.each([
		['the server answers with an error', { status: 503, form: { type: 'error', status: 503 } }],
		['the backend cannot be reached', { status: 502, form: { form: { id: 'f' } } }]
	])('says that nothing was saved when %s', async (_, result) => {
		const { posted } = setUp();
		posted();
		expect(screen.queryByTestId('save-failed')).toBeNull();
		Object.assign(page, result);
		await tick();
		expect(screen.getByTestId('save-failed').textContent).toContain('Not saved.');
		await tick();
		expect(focused()).toBe('save-failed');
		posted();
		await tick();
		expect(screen.queryByTestId('save-failed')).toBeNull();
	});

	it('goes on when the refusal names no field', async () => {
		const { message, posted } = setUp();
		message.set(refused());
		await tick();
		expect(posted().version).toBe('first');
		await fireEvent.click(screen.getByText('Go on'));
		expect(posted().version).toBe('second');
	});
});

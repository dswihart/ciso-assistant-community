import { expect, it, vi } from 'vitest';
import { recordPage } from './recordPage';

vi.mock('sveltekit-flash-message/server', () => ({ setFlash: vi.fn() }));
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

import { defaultWriteFormAction, nestedWriteFormAction } from '#lib/utils/actions.js';

const id = '3f0a4a1e-6d1c-4b0e-9f0e-0a4b8f6f1c11';

it('knows the record behind an edit page, and nothing else', () => {
	expect(recordPage(`/evidences/${id}/edit`)).toBe(`/evidences/${id}`);
	expect(recordPage(`/ebios-rm/${id}/workshop-1/ebios-rm-study/edit`)).toBe(
		`/ebios-rm/${id}/workshop-1/ebios-rm-study`
	);
	expect(recordPage(`/evidences/${id}`)).toBe('');
	expect(recordPage('/evidences')).toBe('');
});

/** Saves a perimeter the way a page at `address` does. The answer is the place it goes to. */
async function save(address: string, write: typeof defaultWriteFormAction | any, more = {}) {
	const body = new FormData();
	body.set('name', 'Head office');
	body.set('folder', id);
	body.set('urlmodel', 'perimeters');
	const url = new URL(address, 'https://localhost');
	const event = {
		url,
		params: { id },
		request: {
			formData: async () => body,
			clone() {
				return this;
			}
		},
		fetch: async () => new Response(JSON.stringify({ id, name: 'Head office' })),
		cookies: { set() {}, get() {} }
	};
	try {
		const answer = await write({ event, urlModel: 'perimeters', action: 'edit', ...more });
		expect(answer.form.valid).toBe(true);
	} catch (answer: any) {
		if (answer?.status === 302) return answer.location;
		throw answer;
	}
	return 'stays';
}

it('goes to the record after saving an edit page that was opened directly', async () => {
	expect(await save(`/perimeters/${id}/edit`, defaultWriteFormAction)).toBe(`/perimeters/${id}`);
});

it('goes back where the edit page came from', async () => {
	const address = `/perimeters/${id}/edit?next=${encodeURIComponent('/perimeters?page=2')}`;
	expect(await save(address, defaultWriteFormAction)).toBe('/perimeters?page=2');
});

it('stays where it is after a dialog', async () => {
	expect(await save(`/perimeters/${id}/edit`, nestedWriteFormAction)).toBe('stays');
	expect(await save(`/perimeters/${id}/edit`, defaultWriteFormAction, { action: 'create' })).toBe(
		'stays'
	);
	expect(await save(`/perimeters/${id}`, defaultWriteFormAction)).toBe('stays');
});

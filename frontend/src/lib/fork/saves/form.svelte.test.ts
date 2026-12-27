import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SubmitFunction } from '$app/forms';

// The shared form with the real form library, the notice about a change by somebody else and the
// errors of the fields, on a screen of an iPad held sideways. Only the server is a stand-in.
const server = vi.hoisted(() => ({ answer: undefined as unknown }));
vi.mock('$app/forms', () => ({
	applyAction: async () => {},
	enhance: (form: HTMLFormElement, submit: SubmitFunction) => {
		const send = async (event: Event) => {
			event.preventDefault();
			const after = await submit({
				action: new URL('http://localhost/risks/1/edit'),
				formData: new FormData(form),
				formElement: form,
				controller: new AbortController(),
				submitter: null,
				cancel: () => {}
			} as never);
			await after?.({ result: server.answer } as never);
		};
		form.addEventListener('submit', send);
		return { destroy: () => form.removeEventListener('submit', send) };
	}
}));
vi.mock('$app/state', () => ({
	page: { data: {}, form: null, status: 200 },
	navigating: { to: null }
}));
// Every message echoes its key: the real translations cost tens of MB.
vi.mock('#lib/utils/i18n.js', () => ({ safeTranslate: (key: string) => key }));
vi.mock('#paraglide/messages.js', () => {
	const messages: object = new Proxy(
		{},
		{
			has: (_, key) => typeof key === 'string' && key !== 'then',
			get: (_, key) => {
				if (typeof key !== 'string' || key === 'then') return undefined;
				return key === 'm' ? messages : () => key;
			}
		}
	);
	return messages;
});

const { default: Form } = await import('#lib/components/Forms/Form.svelte');

const VALUES = { name: 'Fire' };
const scroll = vi.fn();
const scrolledTo = () => scroll.mock.contexts.at(-1) as HTMLElement;

/** One field, and the message that the custom fields could not be loaded. */
const children = createRawSnippet<[any]>((given) => ({
	render: () => `<div>
		<div><label for="name">Name</label><div class="errors"></div><input id="name" /></div>
		<div><p class="text-error-500 text-xs">customFieldsLoadError</p><input id="other" /></div>
	</div>`,
	setup: (root) =>
		given().form.errors.subscribe((errors: any) => {
			const text = errors.name?.[0];
			root.querySelector('.errors')!.innerHTML = text
				? `<p class="text-error-500">${text}</p>`
				: '';
		})
}));

const save = async (answer: { errors?: object; message?: object }) => {
	const form = { id: 'f', valid: false, posted: true, errors: {}, data: VALUES, ...answer };
	server.answer = { type: 'failure', status: 400, data: { form } };
	scroll.mockClear();
	document.querySelector('form')!.requestSubmit();
	await new Promise((resolve) => setTimeout(resolve, 60));
};
const conflict = {
	message: {
		status: 409,
		data: { guard_stale: { version: 'b', changes: [{ field: 'name', sent: true, stored: 'X' }] } }
	}
};
const wrong = { errors: { name: ['Enter a name.'] } };

beforeEach(() => {
	vi.stubGlobal('matchMedia', (query: string) => ({
		matches: query.includes('width < 80rem'),
		addEventListener() {},
		removeEventListener() {}
	}));
	Element.prototype.scrollIntoView = scroll;
	render(Form, {
		data: { id: 'f', valid: false, posted: false, errors: {}, data: VALUES },
		applyAction: false,
		invalidateAll: false,
		children
	} as never);
});
afterEach(() => vi.unstubAllGlobals());

it('keeps a conflict in view, also when the custom fields could not be loaded', async () => {
	await save(conflict);
	const panel = screen.getByTestId('save-conflict');
	expect(document.activeElement).toBe(panel);
	expect(scroll).toHaveBeenCalledOnce();
	expect(scrolledTo()).toBe(panel);
});

it('goes to a wrong field once, and to the conflict of the next save', async () => {
	await save(wrong);
	expect(document.activeElement?.id).toBe('name');
	expect(scroll).toHaveBeenCalledOnce();
	expect(scrolledTo().textContent).toBe('Enter a name.');

	await save(conflict);
	expect(document.activeElement).toBe(screen.getByTestId('save-conflict'));
	expect(scroll).toHaveBeenCalledOnce();

	await save(wrong);
	expect(screen.queryByTestId('save-conflict')).toBeNull();
	expect(document.activeElement?.id).toBe('name');
	expect(scroll).toHaveBeenCalledOnce();
});

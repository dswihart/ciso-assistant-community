import '@testing-library/jest-dom/vitest'; // for the types of the matchers
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, expect, it, vi } from 'vitest';
import type { SubmitFunction } from '$app/forms';

// The real form library runs here. Only the connection is a stand-in, and it is always lost.
const sent = vi.hoisted(() => [] as string[]);
vi.mock('$app/forms', () => ({
	applyAction: async () => {},
	enhance: (form: HTMLFormElement, submit: SubmitFunction) => {
		const send = async (event: Event) => {
			event.preventDefault();
			let cancelled = false;
			const after = await submit({
				action: new URL('http://localhost/login'),
				formData: new FormData(form),
				formElement: form,
				controller: new AbortController(),
				submitter: null,
				cancel: () => (cancelled = true)
			} as never);
			if (cancelled) return;
			sent.push(form.querySelector<HTMLInputElement>('input[name=code]')!.value);
			const result = { type: 'error', error: new TypeError('Failed to fetch') };
			// Like a browser: a fault in the handler goes to the console and stops nothing else.
			await Promise.resolve(after?.({ result } as never)).catch(() => {});
		};
		form.addEventListener('submit', send);
		return { destroy: () => form.removeEventListener('submit', send) };
	}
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
vi.mock('#lib/components/Modals/stores.js', async () => {
	const { readable } = await import('svelte/store');
	return { getModalStore: () => readable([{ title: 'title', body: 'body' }]) };
});

const { default: MFAAuthenticateModal } = await import('./MFAAuthenticateModal.svelte');

const boxes = () => [...document.querySelectorAll<HTMLInputElement>('.wrapper input')];
const paste = (code: string) =>
	fireEvent.paste(boxes()[0], { clipboardData: { getData: () => code } });

beforeEach(() => {
	render(MFAAuthenticateModal, {
		parent: {},
		_form: { id: 'mfa', valid: false, posted: false, errors: {}, data: { code: '' } },
		formAction: '?/mfaAuthenticate'
	} as never);
});

it('says why, empties the boxes and sends the next code after a lost connection', async () => {
	await paste('111111');
	await waitFor(() => expect(sent).toEqual(['111111']));
	expect(await screen.findByText('forkCodeNoAnswer')).toBeInTheDocument();
	expect(boxes().map((box) => box.value)).toEqual(['', '', '', '', '', '']);

	await paste('222222');
	await waitFor(() => expect(sent).toEqual(['111111', '222222']));
});

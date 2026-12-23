import '@testing-library/jest-dom/vitest'; // for the types of the matchers
import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import type { SubmitFunction } from '$app/forms';

// Only the connection is a stand-in.
const answers = vi.hoisted(() => [] as object[]);
const updated = vi.hoisted(() => vi.fn());
vi.mock('$app/forms', () => ({
	enhance: (form: HTMLFormElement, submit?: SubmitFunction) => {
		const send = async (event: Event) => {
			event.preventDefault();
			const after = await submit?.({ formElement: form, formData: new FormData(form) } as never);
			await (after ?? updated)({ result: answers.shift(), update: updated } as never);
		};
		form.addEventListener('submit', send);
		return { destroy: () => form.removeEventListener('submit', send) };
	}
}));
// Every message echoes its key: the real translations cost tens of MB.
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
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/sso/code?next=/home') } }));
vi.mock('#lib/components/Logo/Logo.svelte', () => ({ default: () => {} }));

const { default: Page } = await import('./+page.svelte');

it('says why after a lost connection, and takes the next code', async () => {
	render(Page, { data: { kinds: ['totp'], title: '' }, form: null } as never);
	const field = document.querySelector<HTMLInputElement>('#code')!;

	field.value = '111111';
	answers.push({ type: 'error', error: new TypeError('Failed to fetch') });
	await fireEvent.submit(field.form!);
	expect(await screen.findByRole('alert')).toHaveTextContent('forkCodeNoAnswer');
	expect(field.value).toBe('');
	expect(updated).not.toHaveBeenCalled();

	field.value = '222222';
	answers.push({ type: 'failure', status: 400, data: {} });
	await fireEvent.submit(field.form!);
	await vi.waitFor(() => expect(updated).toHaveBeenCalledOnce());
	expect(screen.queryByRole('alert')).toBeNull();
});

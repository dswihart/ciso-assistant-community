import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import '@testing-library/jest-dom/vitest'; // for the types of the matchers
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubmitFunction } from '$app/forms';

// The page is tested with the answers of the server, so the form helpers are small stand-ins.
const forms = vi.hoisted(() => ({
	sent: [] as { action: string; data: Record<string, string> }[],
	updates: [] as unknown[],
	/** What the server answers. The test sets it, `null` means: no answer yet. */
	answer: null as null | Record<string, unknown>,
	apply: (async () => {}) as (result: unknown) => Promise<void>
}));

vi.mock('$app/forms', () => ({
	applyAction: (result: unknown) => forms.apply(result),
	deserialize: (text: string) => JSON.parse(text),
	enhance: (form: HTMLFormElement, submit: SubmitFunction) => {
		const send = async (event: Event) => {
			event.preventDefault();
			let cancelled = false;
			const action = new URL(form.getAttribute('action') ?? '', 'http://localhost/setup-mfa');
			const formData = new FormData(form);
			const after = await submit({
				action,
				formData,
				formElement: form,
				cancel: () => (cancelled = true)
			} as never);
			if (cancelled) return;
			forms.sent.push({ action: action.search, data: Object.fromEntries(formData) as never });
			if (!forms.answer) return;
			const result = forms.answer;
			await after?.({
				action,
				formData,
				formElement: form,
				result,
				update: async (options: unknown) => {
					forms.updates.push(options);
					await forms.apply(result);
				}
			} as never);
		};
		form.addEventListener('submit', send);
		return { destroy: () => form.removeEventListener('submit', send) };
	}
}));

const startRegistration = vi.hoisted(() => vi.fn());
vi.mock('@simplewebauthn/browser', () => ({ startRegistration }));

// Every message echoes its key and its values: the real translations cost tens of MB.
vi.mock('#paraglide/messages.js', () => {
	const messages: object = new Proxy(
		{},
		{
			has: (_, key) => typeof key === 'string' && key !== 'then',
			get: (_, key) => {
				if (typeof key !== 'string' || key === 'then') return undefined;
				if (key === 'm') return messages;
				return (values?: Record<string, unknown>) =>
					[key, ...Object.values(values ?? {})].join(' ');
			}
		}
	);
	return messages;
});

const { default: Page } = await import('./+page.svelte');

const CODES = ['11112222', '33334444', '55556666'];
const DATA = {
	totp: { secret: 'ABCDEFGHIJKLMNOPQR', totp_url: 'otpauth://totp/x?secret=A&issuer=y' },
	webauthnCreationOptions: { publicKey: {} },
	proof: undefined,
	codesLeft: undefined
};

/** Shows the page. An answer of the server changes the `form` property, as in SvelteKit. */
function open(data: Record<string, unknown> = {}, form: unknown = null) {
	const page = render(Page, { data: { ...DATA, ...data }, form } as never);
	forms.apply = async (result) => {
		await page.rerender({ form: (result as { data?: unknown }).data ?? null } as never);
	};
	return page;
}

const failure = (data: Record<string, unknown>) => ({ type: 'failure', status: 400, data });
/** What a screen reader says after the label. A name that leads nowhere is a mistake. */
const describedBy = (field: HTMLElement) =>
	(field.getAttribute('aria-describedby') ?? '')
		.split(' ')
		.map((id) => {
			expect(document.getElementById(id), `#${id}`).not.toBeNull();
			return document.getElementById(id)!.textContent!.trim();
		})
		.join(' ');

beforeEach(() => {
	Object.assign(forms, { sent: [], updates: [], answer: null });
	startRegistration.mockReset();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => vi.unstubAllGlobals());

describe('the question before the first step', () => {
	it('says why the password is asked again, next to the field', async () => {
		open({ proof: 'password', webauthnCreationOptions: null });
		screen.getByRole('heading', { level: 1, name: 'forkMfaTitle' });
		screen.getByText('forkMfaIntro');
		const field = screen.getByLabelText('password');
		expect(field).toHaveAttribute('type', 'password');
		expect(field).toHaveAttribute('autocomplete', 'current-password');
		expect(describedBy(field)).toContain('forkMfaPasswordWhy');
		// Nothing else can be pressed before that.
		expect(screen.getAllByRole('button')).toHaveLength(1);
	});

	it('asks a person who has only recovery codes for one of them', () => {
		open({ proof: 'recovery_codes', codesLeft: 9 });
		const field = screen.getByLabelText('recoveryCode');
		expect(describedBy(field)).toContain('forkMfaRecoveryWhy 9');
		screen.getByText('forkMfaRecoveryHelp');
		expect(screen.queryByLabelText('password')).toBeNull();
	});

	it('says what was wrong, and puts the cursor back into the field', async () => {
		open({ proof: 'password' });
		const field = screen.getByLabelText('password');
		await fireEvent.input(field, { target: { value: 'nope' } });
		forms.answer = failure({ proof: 'password', proofError: 'forkMfaPasswordWrong' });
		await fireEvent.submit(field.closest('form')!);
		expect(await screen.findByRole('alert')).toHaveTextContent('forkMfaPasswordWrong');
		expect(forms.sent).toEqual([{ action: '?/prove', data: { password: 'nope' } }]);
		await waitFor(() => expect(screen.getByLabelText('password')).toHaveFocus());
		expect(screen.getByLabelText('password')).toHaveAttribute('aria-invalid', 'true');
		expect(describedBy(screen.getByLabelText('password'))).toContain('forkMfaPasswordWrong');
	});

	it('loads the page again after the right answer', async () => {
		open({ proof: 'password' });
		forms.answer = { type: 'success', status: 200, data: {} };
		await fireEvent.submit(screen.getByLabelText('password').closest('form')!);
		await waitFor(() =>
			expect(forms.updates).toEqual([{ refreshAll: true, navigate: false, reset: false }])
		);
	});

	it('stays when the server cannot be reached', async () => {
		open({ proof: 'password' });
		forms.answer = { type: 'error', error: { message: 'x' } };
		await fireEvent.submit(screen.getByLabelText('password').closest('form')!);
		expect(await screen.findByRole('alert')).toHaveTextContent('forkMfaFailed');
		screen.getByLabelText('password');
		expect(forms.updates).toEqual([]);
	});
});

describe('step 1 and 2', () => {
	const chooseApp = () => fireEvent.click(screen.getByRole('button', { name: /authenticatorApp/ }));

	it('offers two buttons that look like buttons', () => {
		open();
		screen.getByRole('heading', { level: 2, name: /forkMfaStep 1.*forkMfaChoose/ });
		const buttons = screen.getAllByRole('button');
		expect(buttons.map((b) => b.textContent)).toEqual([
			expect.stringContaining('authenticatorApp'),
			expect.stringContaining('securityKeys')
		]);
		for (const button of buttons) expect(button.className).toMatch(/\bborder-surface-500\b/);
	});

	it('shows the secret in groups of four and moves the focus to the new step', async () => {
		open();
		await chooseApp();
		const heading = screen.getByRole('heading', { level: 2, name: /forkMfaStep 2/ });
		await waitFor(() => expect(heading).toHaveFocus());
		screen.getByText('ABCD EFGH IJKL MNOP QR');
		screen.getByRole('img', { name: 'forkMfaQrCode' });
	});

	it('copies the secret without the spaces, and says so only when it worked', async () => {
		const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
		vi.stubGlobal('navigator', { clipboard: { writeText } });
		open();
		await chooseApp();
		await fireEvent.click(screen.getByRole('button', { name: 'copy' }));
		expect(writeText).toHaveBeenCalledWith('ABCDEFGHIJKLMNOPQR');
		await screen.findByText('copied');

		writeText.mockRejectedValueOnce(new Error('denied'));
		await fireEvent.click(screen.getByRole('button', { name: 'copy' }));
		await screen.findByText('forkMfaCopyFailed');
		expect(screen.queryByText('copied')).toBeNull();
	});

	it('checks the code by itself after the sixth digit, once', async () => {
		open();
		await chooseApp();
		const field = screen.getByLabelText('forkMfaCodeLabel');
		expect(field).toHaveAttribute('autocomplete', 'one-time-code');
		expect(field).toHaveAttribute('inputmode', 'numeric');
		expect(describedBy(field)).toContain('forkMfaCodeHelp');
		await fireEvent.input(field, { target: { value: '12345' } });
		expect(forms.sent).toEqual([]);
		// A pasted code may hold a space.
		await fireEvent.input(field, { target: { value: '123 456' } });
		await waitFor(() => expect(forms.sent).toHaveLength(1));
		expect(forms.sent[0]).toEqual({ action: '?/activateTOTP', data: { code: '123456' } });
		// Enter while the answer is on its way must not send it a second time.
		await fireEvent.submit(field.closest('form')!);
		expect(forms.sent).toHaveLength(1);
	});

	it('keeps the step and the secret open after a wrong code', async () => {
		open();
		await chooseApp();
		const field = screen.getByLabelText('forkMfaCodeLabel');
		forms.answer = failure({ form: { errors: { code: ['forkMfaCodeWrong'] } } });
		await fireEvent.input(field, { target: { value: '000000' } });
		expect(await screen.findByRole('alert')).toHaveTextContent('forkMfaCodeWrong');
		await waitFor(() => expect(field).toHaveFocus());
		expect(field).toHaveAttribute('aria-invalid', 'true');
		expect(describedBy(field)).toContain('forkMfaCodeWrong');
		screen.getByText('ABCD EFGH IJKL MNOP QR');
		// A new load would make a new secret, and the app would show codes for the old one.
		expect(forms.updates).toEqual([{ refreshAll: false, navigate: false, reset: false }]);
	});

	it('keeps the secret when the password is asked again in the middle', async () => {
		open();
		await chooseApp();
		forms.answer = failure({ proof: 'password' });
		await fireEvent.input(screen.getByLabelText('forkMfaCodeLabel'), {
			target: { value: '123456' }
		});
		const password = await screen.findByLabelText('password');
		expect(screen.queryByLabelText('forkMfaCodeLabel')).toBeNull();
		forms.answer = { type: 'success', status: 200, data: {} };
		await fireEvent.submit(password.closest('form')!);
		await screen.findByLabelText('forkMfaCodeLabel');
		screen.getByText('ABCD EFGH IJKL MNOP QR');
		expect(forms.updates.at(-1)).toEqual({ refreshAll: false, navigate: false, reset: false });
	});

	it('goes back to the choice', async () => {
		open();
		await chooseApp();
		await fireEvent.click(screen.getByRole('button', { name: 'back' }));
		screen.getByRole('heading', { level: 2, name: /forkMfaStep 1/ });
	});
});

describe('a security key', () => {
	async function register(answer: Record<string, unknown>) {
		startRegistration.mockResolvedValue({ id: 'credential' });
		const fetch =
			vi.fn<(url: string, init: RequestInit) => Promise<{ text: () => Promise<string> }>>();
		fetch.mockResolvedValue({ text: async () => JSON.stringify(answer) });
		vi.stubGlobal('fetch', fetch);
		open();
		await fireEvent.click(screen.getByRole('button', { name: /securityKeys/ }));
		await fireEvent.input(screen.getByLabelText('securityKeyName'), { target: { value: 'Blue' } });
		await fireEvent.click(screen.getByRole('button', { name: 'addSecurityKey' }));
		await waitFor(() => expect(fetch).toHaveBeenCalled());
		return fetch.mock.calls[0];
	}

	it('leads to the recovery codes as well', async () => {
		const [url, init] = await register({
			type: 'success',
			status: 200,
			data: { recoveryCodes: CODES }
		});
		expect(url).toBe('?/registerWebAuthn');
		expect((init.body as FormData).get('name')).toBe('Blue');
		await screen.findByRole('heading', { level: 2, name: /forkMfaStep 3/ });
		screen.getByText(CODES[0]);
	});

	it('says that it did not work when the server refuses the key', async () => {
		await register(failure({ form: {} }));
		expect(await screen.findByRole('alert')).toHaveTextContent('webAuthnError');
		screen.getByRole('heading', { level: 2, name: /forkMfaStep 2/ });
	});

	it('asks for the password again when the server wants it', async () => {
		await register(failure({ proof: 'password' }));
		await screen.findByLabelText('password');
	});
});

describe('step 3, the recovery codes', () => {
	it('shows every code, a copy button and a file', async () => {
		const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
		vi.stubGlobal('navigator', { clipboard: { writeText } });
		open({}, { recoveryCodes: CODES });
		screen.getByRole('heading', { level: 2, name: /forkMfaStep 3.*forkMfaCodesTitle/ });
		expect(screen.getAllByRole('listitem').map((li) => li.textContent?.trim())).toEqual(CODES);
		await fireEvent.click(screen.getByRole('button', { name: 'copy' }));
		expect(writeText).toHaveBeenCalledWith(CODES.join('\n'));
		const file = screen.getByRole('link', { name: 'download' });
		expect(file).toHaveAttribute('download', 'ciso-assistant-recovery-codes.txt');
		const text = decodeURIComponent(file.getAttribute('href')!.split(',')[1]);
		for (const code of CODES) expect(text).toContain(code);
		// The question for the way back is gone: the codes would be lost.
		expect(screen.queryByRole('button', { name: 'back' })).toBeNull();
	});

	it('does not go on before the codes are ticked as saved', async () => {
		open({}, { recoveryCodes: CODES });
		expect(screen.getByRole('checkbox')).not.toHaveAttribute('aria-describedby');
		const next = screen.getByRole('link', { name: 'continue' });
		expect(next).toHaveAttribute('href', '/');
		// fireEvent returns false when the click was stopped.
		expect(await fireEvent.click(next)).toBe(false);
		expect(await screen.findByRole('alert')).toHaveTextContent('forkMfaCodesNotSaved');
		const tick = screen.getByRole('checkbox', { name: 'forkMfaCodesSaved' });
		expect(tick).toHaveFocus();
		expect(describedBy(tick)).toContain('forkMfaCodesNotSaved');

		await fireEvent.click(tick);
		expect(screen.queryByRole('alert')).toBeNull();
		next.addEventListener('click', (event) => {
			expect(event.defaultPrevented).toBe(false);
			event.preventDefault(); // jsdom cannot open another page
		});
		await fireEvent.click(next);
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('says where the codes are when they cannot be shown here', async () => {
		open({}, { recoveryCodes: null });
		screen.getByText('forkMfaCodesMissing');
		expect(screen.queryByRole('checkbox')).toBeNull();
		const next = screen.getByRole('link', { name: 'continue' });
		next.addEventListener('click', (event) => {
			expect(event.defaultPrevented).toBe(false);
			event.preventDefault();
		});
		await fireEvent.click(next);
	});
});

describe('the files of this page', () => {
	const folder = join(process.cwd(), 'src/routes/(app)/setup-mfa');
	const files = [...readdirSync(folder).filter((name) => name.endsWith('.svelte')), 'look.ts'];

	// Upstream's page had light colours only, so in dark mode the secret could not be read.
	it.each(files)('%s gives every colour a partner for dark mode', (name) => {
		const source = readFileSync(join(folder, name), 'utf8');
		const single =
			/(?<![\w:-])((?:hover:)?(?:bg|text|border|ring))-(surface|primary|error)-(\d+)(?!-?\d)/g;
		const alone = [...source.matchAll(single)]
			.filter(([, use, colour]) => !source.includes(`dark:${use}-${colour}-`))
			.map(([found]) => found);
		expect(alone).toEqual([]);
	});

	it.each(files)('%s sets no size in px, so the text grows with the browser', (name) => {
		const source = readFileSync(join(folder, name), 'utf8');
		expect(source.match(/text-\[\d+px\]|font-size:\s*\d+px|text-(xs|2xs)\b/g)).toBeNull();
	});

	it.each(['en', 'fr'])('the own texts stand together at the top of %s.json', (locale) => {
		const code = readdirSync(folder).filter((name) => !name.includes('.test.'));
		const used = code.flatMap(
			(name) => readFileSync(join(folder, name), 'utf8').match(/\bforkMfa\w+/g) ?? []
		);
		const keys = Object.keys(
			JSON.parse(readFileSync(join(process.cwd(), `messages/${locale}.json`), 'utf8'))
		);
		const own = keys.filter((key) => key.startsWith('forkMfa'));
		expect(new Set(own)).toEqual(new Set(used));
		const first = keys.findIndex((key) => !key.startsWith('fork') && key !== '$schema');
		expect(keys.slice(first).filter((key) => key.startsWith('fork'))).toEqual([]);
	});
});

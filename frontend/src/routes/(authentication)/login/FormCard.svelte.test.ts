import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// The clean-up of the sign-in page and the automatic single sign-on both leave the page. Only one
// of them may do it.
const spies = vi.hoisted(() => ({ provider: vi.fn(), forget: vi.fn() }));
const here = vi.hoisted(() => ({ url: new URL('http://localhost/login?next=/risk-assessments') }));
vi.mock('$app/state', () => ({ page: here }));
vi.mock('$app/navigation', () => ({
	afterNavigate: (done: (navigation: object) => void) =>
		queueMicrotask(() => done({ from: { route: { id: '/(app)/(internal)/risk-assessments' } } }))
}));
vi.mock('#lib/utils/sign-out.js', () => ({ forgetOnSignIn: spies.forget }));
vi.mock('#lib/allauth.js', () => ({ redirectToProvider: spies.provider }));
vi.mock('#lib/components/Modals/stores.js', () => ({ getModalStore: () => ({}) }));
vi.mock('./mfa/components/MFAAuthenticateModal.svelte', () => ({ default: () => {} }));
vi.mock('#lib/components/Forms/Form.svelte', () => ({ default: () => {} }));
vi.mock('#lib/components/Forms/TextField.svelte', () => ({ default: () => {} }));

const { default: FormCard } = await import('./FormCard.svelte');

const open = (auto_login: boolean) =>
	render(FormCard, {
		form: null,
		data: {
			SSOInfo: {
				is_enabled: true,
				auto_login,
				sp_entity_id: 'openid_connect',
				callback_url: 'https://ciso.example.test/'
			}
		}
	});

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.useRealTimers());

it('loads the page anew after the session of another page ended', async () => {
	open(false);
	await vi.waitFor(() =>
		expect(spies.forget).toHaveBeenCalledWith('/(app)/(internal)/risk-assessments')
	);
	expect(spies.provider).not.toHaveBeenCalled();
});

it('forgets the person, and only goes to the provider when that happens by itself', async () => {
	open(true);
	await vi.waitFor(() => expect(spies.forget).toHaveBeenCalledWith(null));
	expect(spies.provider).toHaveBeenCalledOnce();
});

it('goes to the provider once when the button is tapped twice, and says that it is on the way', async () => {
	open(false);
	const status = screen.getByRole('status');
	expect(status).toHaveTextContent('');
	const button = screen.getByRole('button', { name: 'Login with SSO' });
	button.focus();
	await fireEvent.click(button);
	await fireEvent.click(button);
	expect(spies.provider).toHaveBeenCalledOnce();
	expect(status).toHaveTextContent('Loading');
	expect(button).toHaveAttribute('aria-disabled', 'true');
	expect(button).toHaveFocus();
});

it('can be used again after Back from the provider', async () => {
	open(false);
	const button = screen.getByRole('button', { name: 'Login with SSO' });
	await fireEvent.click(button);
	await fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }));
	expect(button).toHaveAttribute('aria-disabled', 'false');
	expect(screen.getByRole('status')).toHaveTextContent('');
	await fireEvent.click(button);
	expect(spies.provider).toHaveBeenCalledTimes(2);
});

it('can be used again when the provider did not come', async () => {
	vi.useFakeTimers();
	open(false);
	const button = screen.getByRole('button', { name: 'Login with SSO' });
	await fireEvent.click(button);
	expect(button).toHaveAttribute('aria-disabled', 'true');
	await vi.advanceTimersByTimeAsync(10_000);
	await fireEvent.click(button);
	expect(spies.provider).toHaveBeenCalledTimes(2);
});

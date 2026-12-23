import { render } from '@testing-library/svelte';
import { beforeEach, expect, it, vi } from 'vitest';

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

import { isRedirect, redirect } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Every message echoes its key: loading the real translations here would cost tens of MB.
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

const { ALLAUTH_API_URL, BASE_API_URL } = await import('#lib/utils/constants.js');
const { load: layoutLoad } = await import('../+layout.server');
const { load: pageLoad, actions } = await import('./+page.server');

const FACTORS = `${ALLAUTH_API_URL}/account/authenticators`;
const REFUSED = { status: 403, body: { code: 'mfa_enrollment_required' } };
const FINE = { status: 200, body: {} };
const CODES = Array.from({ length: 10 }, (_, i) => String(12345670 + i));

type Answer = { status: number; body: unknown } | Error | (() => never);

/** How the server hook answers a call that needs a fresh proof: it leaves the page. */
const PASSWORD_FIRST = () => redirect(302, '/reauthenticate?method=password&next=%2Fsetup-mfa');
const CODE_FIRST = () =>
	redirect(302, '/reauthenticate?method=mfa&types=recovery_codes&next=%2Fsetup-mfa');

/** A fake server. The factors decide what allauth says, `api` is the answer of every other address. */
function server(factors: string[], api: Answer = FINE, answers: Record<string, Answer> = {}) {
	const list = factors.map((type) =>
		type === 'recovery_codes' ? { type, total_code_count: 10, unused_code_count: 9 } : { type }
	);
	const known: Record<string, Answer> = {
		[`GET ${FACTORS}`]: { status: 200, body: { status: 200, data: list } },
		[`GET ${FACTORS}/totp`]: {
			status: 404,
			body: { status: 404, meta: { secret: 'ABCDEFGHIJKLMNOP', totp_url: 'otpauth://totp/x' } }
		},
		[`GET ${FACTORS}/webauthn`]: {
			status: 200,
			body: { status: 200, data: { creation_options: { publicKey: {} } } }
		},
		[`GET ${FACTORS}/recovery-codes`]: {
			status: 200,
			body: { status: 200, data: { unused_codes: CODES } }
		},
		...answers
	};
	return vi.fn(async (url: string, init?: RequestInit) => {
		const answer = known[`${init?.method ?? 'GET'} ${url}`] ?? api;
		if (typeof answer === 'function') answer();
		if (answer instanceof Error) throw answer;
		const { status, body } = answer as { status: number; body: unknown };
		return Response.json(body, { status });
	});
}

type Person = Record<string, unknown> | null;

const PERSON = {
	is_superuser: false,
	is_local: true,
	is_sso: false,
	is_third_party: false,
	has_mfa_enabled: false
};

function event(
	path: string,
	fetch: ReturnType<typeof server>,
	{ user = PERSON as Person, enforce_mfa = false, form = {} as Record<string, string> } = {}
) {
	const reads: string[] = [];
	const headers: Record<string, string> = {};
	return {
		reads,
		headers,
		fetch,
		request: {
			headers: new Headers(),
			formData: async () => {
				const data = new FormData();
				for (const [name, value] of Object.entries(form)) data.set(name, value);
				return data;
			}
		},
		cookies: { get: () => undefined, set: vi.fn(), delete: vi.fn() },
		setHeaders: (more: Record<string, string>) => Object.assign(headers, more),
		url: {
			// SvelteKit runs a layout again on every navigation once its load has read the path.
			get pathname() {
				reads.push('pathname');
				return path.split('?')[0];
			},
			search: path.includes('?') ? path.slice(path.indexOf('?')) : ''
		},
		locals: {
			getUser: async () => user,
			getSettings: async () => ({ enforce_mfa }),
			getFeatureFlags: async () => ({ tasks: false })
		}
	};
}

/** Where a load or an action sends the person, or what it returns. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loads and actions return different things
async function outcome(run: () => unknown): Promise<{ to?: string; data?: any }> {
	try {
		return { data: await run() };
	} catch (err) {
		if (isRedirect(err)) return { to: err.location };
		throw err;
	}
}

const openPage = (e: ReturnType<typeof event>) => outcome(() => layoutLoad(e as never));
const openSetUp = (e: ReturnType<typeof event>) => outcome(() => pageLoad(e as never));

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('the check in front of every page', () => {
	it.each([
		['a local user', {}],
		['an administrator', { is_superuser: true }],
		['a person with a linked SSO account', { is_sso: true }],
		['a person who only has an SSO account', { is_sso: true, is_local: false }],
		['a respondent', { is_third_party: true }]
	])('%s without a second factor lands on the set-up page', async (_, more) => {
		const user = { ...PERSON, ...more };
		// The setting alone is enough, and so is the refusal of the API.
		expect(await openPage(event('/analytics', server([]), { user, enforce_mfa: true }))).toEqual({
			to: '/setup-mfa'
		});
		expect(await openPage(event('/analytics', server([], REFUSED), { user }))).toEqual({
			to: '/setup-mfa'
		});
	});

	it('a person who has only recovery codes lands there too, because the API refuses them', async () => {
		const user = { ...PERSON, has_mfa_enabled: true };
		const result = await openPage(event('/', server(['recovery_codes'], REFUSED), { user }));
		expect(result).toEqual({ to: '/setup-mfa' });
	});

	it('finds the code wherever it stands in the refusal', async () => {
		const nested = { status: 403, body: { detail: { code: 'mfa_enrollment_required' } } };
		expect((await openPage(event('/', server([], nested)))).to).toBe('/setup-mfa');
	});

	it.each([
		['the API answers', FINE],
		['the API refuses for another reason', { status: 403, body: { code: 'guard.other' } }],
		['the API fails', { status: 500, body: { code: 'mfa_enrollment_required' } }],
		['the API cannot be reached', new TypeError('fetch failed')]
	])('nobody is sent there when nothing asks for a second factor and %s', async (_, api) => {
		const result = await openPage(event('/analytics', server([], api as Answer)));
		expect(result.to).toBeUndefined();
		expect(result.data.user).toEqual(PERSON);
	});

	it.each(['/setup-mfa', '/reauthenticate'])('%s itself stays open', async (path) => {
		const result = await openPage(event(path, server([], REFUSED), { enforce_mfa: true }));
		expect(result.to).toBeUndefined();
	});

	it('does not make the layout load again on every navigation', async () => {
		const user = { ...PERSON, has_mfa_enabled: true };
		const enrolled = event('/analytics', server(['totp']), { user, enforce_mfa: true });
		await openPage(enrolled);
		const notAsked = event('/analytics', server([]));
		await openPage(notAsked);
		expect([...enrolled.reads, ...notAsked.reads]).toEqual([]);
	});

	it('still sends a visitor to the sign-in page', async () => {
		// With the whole address, so that the page comes back as it was asked for.
		expect(await openPage(event('/analytics?tab=1', server([]), { user: null }))).toEqual({
			to: '/login?next=%2Fanalytics%3Ftab%3D1'
		});
	});
});

describe('the two pages never send a person in circles', () => {
	const factors = [[], ['recovery_codes'], ['totp'], ['webauthn'], ['totp', 'recovery_codes']];
	const cases = factors.flatMap((types) =>
		[FINE, REFUSED].flatMap((api) => [true, false].map((enforce) => ({ types, api, enforce })))
	);

	it.each(cases)('factors $types, API $api.status, setting $enforce', async (state) => {
		const { types, api, enforce: enforce_mfa } = state;
		const user = { ...PERSON, has_mfa_enabled: types.length > 0 };
		const options = { user, enforce_mfa };
		const there = await openPage(event('/', server(types, api), options));
		const back = await openSetUp(event('/setup-mfa', server(types, api), options));
		expect([there.to, back.to]).not.toEqual(['/setup-mfa', '/']);
	});
});

describe('the set-up page', () => {
	it('checks the session itself, because it stands outside the menu frame', async () => {
		expect(await openSetUp(event('/setup-mfa', server([]), { user: null }))).toEqual({
			to: '/login?next=/setup-mfa'
		});
	});

	it.each(['totp', 'webauthn'])('sends a person who has %s on to the start page', async (type) => {
		const result = await openSetUp(event('/setup-mfa', server([type, 'recovery_codes'])));
		expect(result).toEqual({ to: '/' });
	});

	it('asks for the password itself instead of leaving for an unexplained page', async () => {
		const fetch = server([], REFUSED, { [`GET ${FACTORS}/webauthn`]: PASSWORD_FIRST });
		const { data } = await openSetUp(event('/setup-mfa', fetch));
		expect(data).toMatchObject({ proof: 'password', webauthnCreationOptions: null });
	});

	it('asks a person who has only recovery codes for one of them, and says how many are left', async () => {
		const fetch = server(['recovery_codes'], REFUSED, { [`GET ${FACTORS}/webauthn`]: CODE_FIRST });
		const { data } = await openSetUp(event('/setup-mfa', fetch));
		expect(data).toMatchObject({ proof: 'recovery_codes', codesLeft: 9 });
	});

	it('offers both choices once the server is satisfied', async () => {
		const { data } = await openSetUp(event('/setup-mfa', server([], REFUSED)));
		expect(data.proof).toBeUndefined();
		expect(data.totp.secret).toBe('ABCDEFGHIJKLMNOP');
		expect(data.webauthnCreationOptions).toEqual({ publicKey: {} });
	});

	it('still follows the way to the sign-in page when the session has ended', async () => {
		const ended = () => redirect(302, '/login?next=/setup-mfa');
		const fetch = server([], REFUSED, { [`GET ${FACTORS}/webauthn`]: ended });
		expect((await openSetUp(event('/setup-mfa', fetch))).to).toBe('/login?next=/setup-mfa');
	});

	it('is not stored by the browser, because it shows the secret', async () => {
		const e = event('/setup-mfa', server([]));
		await openSetUp(e);
		expect(e.headers['cache-control']).toBe('no-store');
	});
});

/** Runs an action the way the page calls it. */
async function act(
	name: 'prove' | 'activateTOTP' | 'registerWebAuthn',
	form: Record<string, string>,
	fetch: ReturnType<typeof server>
) {
	const { to, data } = await outcome(() =>
		(actions[name] as (e: unknown) => unknown)(event('/setup-mfa', fetch, { form }))
	);
	return { to, status: data?.status, ...(data?.data ?? data) };
}

const posts = (fetch: ReturnType<typeof server>) =>
	fetch.mock.calls
		.filter(([, init]) => init?.method === 'POST')
		.map(([url, init]) => [url, init?.body && JSON.parse(String(init.body))]);

describe('proving who you are', () => {
	const PASSWORD = `POST ${ALLAUTH_API_URL}/auth/reauthenticate`;
	const CODE = `POST ${ALLAUTH_API_URL}/auth/2fa/reauthenticate`;
	const wrong = (code: string) => ({
		status: 400,
		body: { status: 400, errors: [{ code, message: 'text of the server' }] }
	});

	it('sends the password', async () => {
		const fetch = server([]);
		const result = await act('prove', { password: 'a b' }, fetch);
		expect(posts(fetch)).toEqual([[`${ALLAUTH_API_URL}/auth/reauthenticate`, { password: 'a b' }]]);
		expect(result.proof).toBeUndefined();
		expect(result.status).toBeUndefined();
	});

	it('sends the recovery code without the spaces people type', async () => {
		const fetch = server(['recovery_codes']);
		await act('prove', { code: ' 1234 5678 ' }, fetch);
		expect(posts(fetch)).toEqual([
			[`${ALLAUTH_API_URL}/auth/2fa/reauthenticate`, { code: '12345678' }]
		]);
	});

	it.each([
		[{ password: 'x' }, PASSWORD, wrong('incorrect_password'), 'password', 'forkMfaPasswordWrong'],
		[{ code: '1' }, CODE, wrong('incorrect_code'), 'recovery_codes', 'forkMfaRecoveryWrong'],
		[{ code: '1' }, CODE, wrong('something_else'), 'recovery_codes', 'text of the server'],
		[
			{ password: 'x' },
			PASSWORD,
			{ status: 429, body: { status: 429 } },
			'password',
			'tooManyAttempts'
		],
		[{ password: 'x' }, PASSWORD, { status: 401, body: {} }, 'password', 'forkMfaFailed']
	])('asks again and says why: %j', async (form, address, answer, proof, proofError) => {
		const result = await act('prove', form as never, server([], REFUSED, { [address]: answer }));
		expect(result).toMatchObject({ status: answer.status, proof, proofError });
	});
});

describe('the last step', () => {
	const ADD = `POST ${FACTORS}/totp`;
	const KEY = `POST ${FACTORS}/webauthn`;
	const DONE = { status: 200, body: { status: 200, data: {} } };
	const WAYS = [
		['activateTOTP', { code: '123456' }, ADD],
		['registerWebAuthn', { name: 'My key', credential: '{"id":"x"}' }, KEY]
	] as const;

	it.each(WAYS)('%s ends the other sessions and hands over the recovery codes', async (...way) => {
		const [name, form, address] = way;
		const fetch = server([], FINE, { [address]: DONE });
		const result = await act(name, form, fetch);
		// No redirect: the codes would be lost on the way.
		expect(result).toEqual({ to: undefined, status: undefined, recoveryCodes: CODES });
		expect(posts(fetch).map(([url]) => url)).toContain(`${BASE_API_URL}/iam/revoke-sessions/`);
	});

	it.each(WAYS)('%s still counts when the codes cannot be shown', async (name, form, address) => {
		for (const codes of [
			{ status: 404, body: { status: 404 } },
			{ status: 200, body: { status: 200, data: { unused_code_count: 10 } } },
			new TypeError('fetch failed')
		]) {
			const answers = { [address]: DONE, [`GET ${FACTORS}/recovery-codes`]: codes };
			const result = await act(name, form, server([], FINE, answers));
			expect(result).toEqual({ to: undefined, status: undefined, recoveryCodes: null });
		}
	});

	it.each(WAYS)('%s asks for the password again when it was too long ago', async (...way) => {
		const [name, form, address] = way;
		const result = await act(name, form, server([], REFUSED, { [address]: PASSWORD_FIRST }));
		expect(result).toMatchObject({ to: undefined, status: 401, proof: 'password' });
	});

	it('says what to do after a wrong code', async () => {
		const answer = {
			status: 400,
			body: { status: 400, errors: [{ param: 'code', code: 'incorrect_code', message: 'x' }] }
		};
		const result = await act(
			'activateTOTP',
			{ code: '000000' },
			server([], FINE, { [ADD]: answer })
		);
		expect(result.status).toBe(400);
		expect(result.form.errors.code).toEqual(['forkMfaCodeWrong']);
		expect(result.recoveryCodes).toBeUndefined();
	});

	it('says something too when the server gives no reason', async () => {
		const answer = { status: 429, body: { status: 429 } };
		const result = await act(
			'activateTOTP',
			{ code: '000000' },
			server([], FINE, { [ADD]: answer })
		);
		expect(result.status).toBe(429);
		expect(result.form.errors.code).toEqual(['tooManyAttempts']);
	});
});

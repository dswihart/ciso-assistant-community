import { ALLAUTH_API_URL } from '#lib/utils/constants.js';
import { getSecureRedirect } from '#lib/utils/helpers.js';
import { m } from '#paraglide/messages.js';
import { fail, isRedirect, redirect, type RequestEvent } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

// After single sign-on: this app's own second factor. The identity provider has said who it is, and
// the backend waits for the code. Until then there is no token, only a session that waits.

type Kind = 'totp' | 'recovery_codes' | 'webauthn';
interface Answer {
	status: number;
	data?: { flows?: { id: string; is_pending?: boolean; types?: Kind[] }[] };
	meta?: { access_token?: string; session_token?: string };
	errors?: { code?: string }[];
}

const TOO_LATE = '/login?error=forkSsoTooLate';

const nextPage = (url: URL) => getSecureRedirect(url.searchParams.get('next')) || '/';

async function ask(event: RequestEvent, path: string, body?: object): Promise<Answer> {
	try {
		const answer = await event.fetch(`${ALLAUTH_API_URL}/auth/${path}`, {
			method: body ? 'POST' : 'GET',
			body: body && JSON.stringify(body)
		});
		return { ...(await answer.json()), status: answer.status };
	} catch (err) {
		// The server hook answers a session that has ended with a redirect to this very page.
		if (isRedirect(err)) redirect(302, TOO_LATE);
		return { status: 502 };
	}
}

const waitsFor = (answer: Answer) =>
	answer.data?.flows?.find((flow) => flow.id === 'mfa_authenticate' && flow.is_pending)?.types;

export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'no-store' });
	if (!event.cookies.get('allauth_session_token')) redirect(302, '/login');
	const answer = await ask(event, 'session');
	if (answer.status === 200 && event.cookies.get('token')) redirect(302, nextPage(event.url));
	const kinds = waitsFor(answer);
	if (!kinds) redirect(302, TOO_LATE);
	return { kinds, title: m.forkSsoCodeTitle() };
};

async function enter(event: RequestEvent, path: string, body: object, wrong: string) {
	const answer = await ask(event, path, body);
	const { access_token: token, session_token: session } = answer.meta ?? {};
	if (answer.status === 200 && token && session) {
		for (const [name, value] of Object.entries({ token, allauth_session_token: session })) {
			event.cookies.set(name, value, { httpOnly: true, sameSite: 'lax', path: '/', secure: true });
		}
		// The way back from the provider used it. From here on the two above count.
		event.cookies.delete('sessionid', { path: '/' });
		redirect(303, nextPage(event.url));
	}
	// The backend has two limits. The one for wrong codes answers 400, also to the right code.
	const locked = answer.errors?.some((error) => error.code === 'too_many_login_attempts');
	if (answer.status === 429 || locked) return fail(429, { problem: m.tooManyAttempts() });
	if (answer.status === 401 || answer.status === 409) redirect(303, TOO_LATE);
	if (answer.status >= 500) return fail(502, { problem: m.forkCodeNoAnswer() });
	return fail(400, { problem: wrong });
}

export const actions: Actions = {
	code: async (event) => {
		const entry = await event.request.formData();
		const code = String(entry.get('code') ?? '').replace(/\s/g, '');
		const wrong = entry.has('recovery') ? m.forkMfaRecoveryWrong() : m.forkMfaCodeWrong();
		return enter(event, '2fa/authenticate', { code }, wrong);
	},
	key: async (event) => {
		let credential: unknown;
		try {
			credential = JSON.parse(String((await event.request.formData()).get('credential')));
		} catch {
			return fail(400, { problem: m.webAuthnError() });
		}
		return enter(event, 'webauthn/authenticate', { credential }, m.webAuthnError());
	}
};

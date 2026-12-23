import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
import { part, passOn } from './sso-passage';

const APP = 'https://ciso.example.test';
const backend = vi.fn<typeof fetch>();

beforeEach(() => vi.stubGlobal('fetch', backend));
afterEach(() => {
	backend.mockReset();
	vi.unstubAllGlobals();
});

function event(path: string, init: RequestInit = {}, cookies: Record<string, string> = {}) {
	return {
		url: new URL(APP + path),
		request: new Request(APP + path, init),
		cookies: { get: (name: string) => cookies[name] },
		getClientAddress: () => '192.0.2.7'
	} as unknown as RequestEvent;
}

const sent = () => {
	const [address, init] = backend.mock.calls[0];
	return { address: String(address), init: init!, headers: new Headers(init!.headers) };
};

const reasonIn = (answer: Response) => {
	const cookie = answer.headers.getSetCookie().find((text) => text.startsWith('flash='))!;
	return JSON.parse(decodeURIComponent(cookie.slice(6).split(';')[0])).message;
};

it('passes the answer of the backend on as it is, with every cookie', async () => {
	const headers = new Headers({ location: `${APP}/risk-assessments`, 'x-internal': 'no' });
	headers.append('set-cookie', 'token=a; HttpOnly');
	headers.append('set-cookie', 'allauth_session_token=b; HttpOnly');
	backend.mockResolvedValue(new Response(null, { status: 302, headers }));

	const answer = await passOn(event('/api/x/?code=1&state=2'), '/x/');
	expect(answer.status).toBe(302);
	expect(answer.headers.get('location')).toBe(`${APP}/risk-assessments`);
	expect(answer.headers.getSetCookie()).toHaveLength(2);
	expect(answer.headers.has('x-internal')).toBe(false);
	expect(sent().address).toMatch(/\/x\/\?code=1&state=2$/);
	expect(sent().init.redirect).toBe('manual');
});

it('sends only the cookies that single sign-on reads, and never a token', async () => {
	backend.mockResolvedValue(new Response(null));
	const cookies = { sessionid: 's', csrftoken: 'c', token: 'secret', allauth_session_token: 'x' };
	const headers = { authorization: 'Token secret', 'x-forwarded-host': 'other.example.test' };
	await passOn(event('/api/x/', { headers }, cookies), '/x/');
	expect(sent().headers.get('cookie')).toBe('sessionid=s; csrftoken=c');
	expect(sent().headers.has('authorization')).toBe(false);
	expect(sent().headers.has('x-forwarded-host')).toBe(false);
	expect(sent().headers.get('x-forwarded-for')).toBe('192.0.2.7');
});

it('passes a form on without a change', async () => {
	backend.mockResolvedValue(new Response(null));
	const body = 'SAMLResponse=PHNhbWw%2B&RelayState=%2F';
	const type = 'application/x-www-form-urlencoded';
	await passOn(
		event('/api/x/', { method: 'POST', body, headers: { 'content-type': type } }),
		'/x/'
	);
	expect(new TextDecoder().decode(sent().init.body as ArrayBuffer)).toBe(body);
	expect(sent().headers.get('content-type')).toBe(type);
});

it('gives the no of the provider its own name back', async () => {
	backend.mockResolvedValue(new Response(null));
	await passOn(event('/api/x/?provider_error=access_denied&state=2'), '/x/');
	expect(sent().address).toMatch(/\?state=2&error=access_denied$/);
});

it('goes back to the sign-in page when the backend does not answer', async () => {
	backend.mockRejectedValue(new TypeError('fetch failed'));
	const answer = await passOn(event('/api/x/'), '/x/');
	expect(answer.headers.get('location')).toBe('/login');
	expect(reasonIn(answer)).toMatch(/cannot be reached/);
});

it('gives the reason in a cookie that stays on the way back from the provider', async () => {
	const headers = new Headers({ location: `${APP}/login?error=ssoEmailNotVerified` });
	headers.append('set-cookie', 'sessionid=""; Max-Age=0');
	backend.mockResolvedValue(new Response(null, { status: 302, headers }));
	const answer = await passOn(event('/api/x/'), '/x/');
	expect(answer.headers.get('location')).toBe('/login');
	expect(answer.headers.getSetCookie()).toHaveLength(2);
	expect(answer.headers.getSetCookie()[1]).toMatch(/; SameSite=Lax; Secure$/);
	expect(reasonIn(answer)).toMatch(/unverified/);
});

it('lets no part of an address lead somewhere else', () => {
	expect(part('../../folders')).toBe('..%2F..%2Ffolders');
	expect(part('a?b#c')).toBe('a%3Fb%23c');
});

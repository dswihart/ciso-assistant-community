import { BASE_API_URL } from '#lib/utils/constants.js';
import { safeTranslate } from '#lib/utils/i18n.js';
import type { RequestEvent } from '@sveltejs/kit';

// Single sign-on: the few addresses that the browser and the identity provider have to reach. The
// proxy knows only the frontend, so the routes below /api/iam/sso and /api/accounts pass them on to
// the backend as they are. Whether they are open is decided there (guard/policy/doors.py).
//
// The global fetch, not event.fetch: that one adds the token of the person and calls every body
// JSON. No other cookie goes along than the ones these addresses read.

const COOKIES = ['sessionid', 'csrftoken', 'saml-acs-session'];
const HEADERS = ['content-type', 'origin', 'referer', 'accept-language', 'user-agent'];
const HEADERS_BACK = ['content-type', 'location', 'cache-control'];

/** `path` starts below /api. Every part of it that comes from the address has to be encoded. */
export async function passOn(event: RequestEvent, path: string): Promise<Response> {
	const headers = new Headers();
	for (const name of HEADERS) {
		const value = event.request.headers.get(name);
		if (value) headers.set(name, value);
	}
	const cookies = COOKIES.flatMap((name) => {
		const value = event.cookies.get(name);
		return value ? [`${name}=${encodeURIComponent(value)}`] : [];
	});
	if (cookies.length > 0) headers.set('cookie', cookies.join('; '));
	try {
		headers.set('x-forwarded-for', event.getClientAddress());
	} catch {
		// Only counts attempts for each address. The sign-in works without it.
	}

	const search = new URLSearchParams(event.url.search);
	// The proxy renames it on the way in. The backend gets it under its own name.
	const error = search.get('provider_error');
	if (error !== null) {
		search.delete('provider_error');
		search.set('error', error);
	}

	let answer: Response;
	try {
		answer = await fetch(`${BASE_API_URL}${path}${search.size > 0 ? `?${search}` : ''}`, {
			method: event.request.method,
			headers,
			body: event.request.method === 'POST' ? await event.request.arrayBuffer() : undefined,
			redirect: 'manual' // the browser has to follow it, not this server
		});
	} catch {
		return toSignIn('forkSsoNotReached');
	}
	const back = answer.headers.get('location');
	const target = back ? new URL(back, event.url) : undefined;
	const reason = target?.pathname === '/login' && target.searchParams.get('error');
	if (reason) return toSignIn(reason, answer);

	const headersBack = new Headers();
	for (const name of HEADERS_BACK) {
		const value = answer.headers.get(name);
		if (value) headersBack.set(name, value);
	}
	for (const cookie of answer.headers.getSetCookie()) headersBack.append('set-cookie', cookie);
	return new Response(answer.body, { status: answer.status, headers: headersBack });
}

/**
 * The sign-in page says why. The message is in a cookie that every browser keeps on the way back
 * from the provider.
 */
function toSignIn(reason: string, answer?: Response): Response {
	const headers = new Headers({ location: '/login', 'cache-control': 'no-store' });
	for (const cookie of answer?.headers.getSetCookie() ?? []) headers.append('set-cookie', cookie);
	const message = JSON.stringify({ type: 'error', message: safeTranslate(reason) });
	headers.append(
		'set-cookie',
		`flash=${encodeURIComponent(message)}; Path=/; Max-Age=120; SameSite=Lax; Secure`
	);
	return new Response(null, { status: 302, headers });
}

/** One part of an address, so that nothing in it leads to another address. */
export const part = (value: string | undefined) => encodeURIComponent(value ?? '');

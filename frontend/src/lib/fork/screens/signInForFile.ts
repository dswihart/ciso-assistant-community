import type { RequestEvent } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { BASE_API_URL } from '#lib/utils/constants.js';
import { discardBody } from '#lib/utils/responses.js';
import { pageWithFile } from './fileAddress.js';

const COOKIES = ['token', 'allauth_session_token'];

/**
 * Did a person open this address in a window? A call of a program or of a page is none, and neither is
 * a link that only saves a file: it would save the sign-in page under the name of the file. Safari does
 * not mark such a link, so without the mark of a window the answer stays as it is.
 */
const isOpened = ({ method, headers }: Request): boolean =>
	method === 'GET' &&
	headers.get('sec-fetch-mode') === 'navigate' &&
	headers.get('sec-fetch-dest') === 'document';

/** Only a clear answer counts. A failure of the server ends no session. */
async function hasEnded(event: RequestEvent): Promise<boolean> {
	if (!event.cookies.get('token')) return true;
	const answer = await event.fetch(`${BASE_API_URL}/iam/current-user/`).catch(() => undefined);
	await discardBody(answer);
	return answer?.status === 401;
}

/**
 * Leads to the sign-in when somebody opens the address of a file after the session has ended. A page
 * has layouts that do this, and a file has none, so it answered with an error. Many files answer 400
 * for every refusal, so the session is asked for and the number does not count.
 */
export const signInForFile: Handle = async ({ event, resolve }) => {
	const answer = await resolve(event);
	if (answer.status < 400 || !event.route.id?.startsWith('/(app)/')) return answer;
	if (!isOpened(event.request) || !(await hasEnded(event))) return answer;
	await discardBody(answer);
	const next = encodeURIComponent(pageWithFile(event.url));
	const headers = new Headers({ Location: `/login?next=${next}` });
	// The sign-in page takes the old ones for a session, and forgets the way back.
	for (const name of COOKIES)
		headers.append('Set-Cookie', `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
	return new Response(null, { status: 302, headers });
};

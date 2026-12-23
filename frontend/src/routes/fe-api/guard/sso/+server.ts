import { BASE_API_URL } from '#lib/utils/constants.js';
import type { RequestHandler } from './$types';

/** The switches of .env and the addresses for the identity provider. Administrators only. */
export const GET: RequestHandler = async ({ fetch }) => {
	const answer = await fetch(`${BASE_API_URL}/guard/sso/`);
	return new Response(await answer.text(), {
		status: answer.status,
		headers: { 'content-type': 'application/json' }
	});
};

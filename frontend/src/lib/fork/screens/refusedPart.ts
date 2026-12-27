import { error } from '@sveltejs/kit';
import { BASE_API_URL } from '#lib/utils/constants.js';
import { discardBody } from '#lib/utils/responses.js';

/**
 * Whether the server refused a part of a record because this person has no such record. For some parts
 * it does not say so itself: then it answers with 403 or a failure, and the record is asked for. That
 * answer is the same for a record that is gone and for one that the person may not see.
 * @param record address of the record below the API, such as `evidences/<id>`
 */
export async function isMissing(
	refusal: Response,
	record: string,
	fetch: typeof globalThis.fetch
): Promise<boolean> {
	if (refusal.status === 404) return true;
	if (refusal.ok || refusal.status === 401) return false;
	const answer = await fetch(`${BASE_API_URL}/${record}/`);
	await discardBody(answer);
	return answer.status === 404;
}

/** Hands a refusal on: 401, 403 and 404 with their own number, everything else as a failure. */
export async function refuse(
	refusal: Response,
	record: string,
	fetch: typeof globalThis.fetch
): Promise<never> {
	await discardBody(refusal);
	if (await isMissing(refusal, record, fetch)) error(404, 'Not found');
	error([401, 403].includes(refusal.status) ? refusal.status : 500, 'This could not be loaded.');
}

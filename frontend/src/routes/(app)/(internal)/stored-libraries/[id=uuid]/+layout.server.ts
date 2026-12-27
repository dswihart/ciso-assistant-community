import { recordToShow } from '#lib/fork/screens/recordToShow.js';
import { BASE_API_URL } from '#lib/utils/constants.js';
import type { LayoutServerLoad } from './$types';

/**
 * Leads to the libraries when there is none with this id. The page reads its library in a `load` that
 * runs in the browser too, and a message can only be set here.
 */
export const load: LayoutServerLoad = async (event) => {
	const answer = await event.fetch(`${BASE_API_URL}/stored-libraries/${event.params.id}/`);
	await recordToShow(answer, event, { list: '/libraries' });
};

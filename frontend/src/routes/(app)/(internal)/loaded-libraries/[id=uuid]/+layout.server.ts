import { recordToShow } from '#lib/fork/screens/recordToShow.js';
import { BASE_API_URL } from '#lib/utils/constants.js';
import type { LayoutServerLoad } from './$types';

/** Leads to the libraries when there is none with this id, as the layout of the stored libraries does. */
export const load: LayoutServerLoad = async (event) => {
	const answer = await event.fetch(`${BASE_API_URL}/loaded-libraries/${event.params.id}/`);
	await recordToShow(answer, event, { list: '/libraries' });
};

import { BASE_API_URL } from '#lib/utils/constants.js';
import { fetchAllPages } from '#lib/utils/pagination.js';

import type { PageServerLoad } from './$types';

export const load = (async ({ fetch }) => {
	const endpoint = `${BASE_API_URL}/requirement-mapping-sets/`;

	const data = await fetchAllPages(fetch, endpoint);

	return { data, title: 'visualizeAppliedMapping' };
}) satisfies PageServerLoad;

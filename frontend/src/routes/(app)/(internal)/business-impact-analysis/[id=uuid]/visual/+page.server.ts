import { recordToShow } from '#lib/fork/screens/recordToShow.js';
import { BASE_API_URL } from '#lib/utils/constants.js';

import type { PageServerLoad } from './$types';

export const load = (async (event) => {
	const { fetch, params } = event;
	const endpoint = `${BASE_API_URL}/resilience/business-impact-analysis/${params.id}/build-table/`;
	const res = await fetch(endpoint);
	const data = await recordToShow(res, event);

	return { data };
}) satisfies PageServerLoad;

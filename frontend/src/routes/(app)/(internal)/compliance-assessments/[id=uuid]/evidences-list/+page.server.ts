import { BASE_API_URL } from '#lib/utils/constants.js';
import { recordToShow } from '#lib/fork/screens/recordToShow.js';

import type { PageServerLoad } from './$types';

export const load = (async (event) => {
	const { fetch, params } = event;
	const URLModel = 'compliance-assessments';
	const endpoint = `${BASE_API_URL}/${URLModel}/${params.id}/`;

	const res = await fetch(endpoint);
	const compliance_assessment = await recordToShow(res, event);
	return { URLModel, compliance_assessment, title: 'Associated Evidences' };
}) satisfies PageServerLoad;

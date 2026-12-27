import { BASE_API_URL } from '#lib/utils/constants.js';

import type { RequestHandler } from './$types';
import { errorFromBody } from '#lib/utils/errors.js';
import { quickCosts } from '#lib/fork/results/actionPlan.js'; // fork
import { planRows } from '#lib/fork/results/planRows.js'; // fork

export const GET: RequestHandler = async ({ fetch, params, url, locals }) => {
	const endpoint = `${BASE_API_URL}/risk-assessments/${params.id}/action-plan/${
		url.searchParams ? '?' + url.searchParams.toString() : ''
	}`;

	const res = await planRows(fetch, endpoint, {
		quick: quickCosts(`risk_assessments=${params.id}&link_type=all`),
		settings: locals.getSettings
	});
	if (!res.ok) {
		errorFromBody(res.status, await res.json());
	}
	const data = await res.json();

	return new Response(JSON.stringify(data), {
		headers: {
			'Content-Type': 'application/json'
		}
	});
};

import { controlsWithCost } from '#lib/fork/results/actionPlan.js';
import { errorFromBody } from '#lib/utils/errors.js';
import type { RequestHandler } from './$types';

/** The controls of the findings, as in the list of controls, and their yearly cost. */
export const GET: RequestHandler = async ({ fetch, params, url, locals }) => {
	const query = new URLSearchParams(url.searchParams);
	query.set('findings_assessments', params.id);
	const res = await controlsWithCost(fetch, query, locals.getSettings);
	if (!res.ok) errorFromBody(res.status, await res.json());
	return res;
};

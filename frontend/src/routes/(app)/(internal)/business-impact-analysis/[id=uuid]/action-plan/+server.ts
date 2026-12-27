import { controlRows, planOfAnalysis } from '#lib/fork/results/actionPlan.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ fetch, params, url, locals }) => {
	const { controls } = await planOfAnalysis(fetch, params.id);
	return controlRows(fetch, controls, url.searchParams, locals.getSettings);
};

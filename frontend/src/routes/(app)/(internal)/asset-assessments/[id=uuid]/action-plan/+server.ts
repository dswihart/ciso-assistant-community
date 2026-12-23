import { controlRows, planOfAsset } from '#lib/fork/results/actionPlan.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ fetch, params, url }) => {
	const { controls } = await planOfAsset(fetch, params.id);
	return controlRows(fetch, controls, url.searchParams);
};

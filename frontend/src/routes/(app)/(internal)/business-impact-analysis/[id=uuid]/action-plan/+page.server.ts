import { leftOut, planOfAnalysis } from '#lib/fork/results/actionPlan.js';
import { m } from '#paraglide/messages.js';

import type { PageServerLoad } from './$types';

export const load = (async ({ fetch, params }) => {
	const { record, controls } = await planOfAnalysis(fetch, params.id);
	return { record, leftOut: leftOut(controls), title: m.actionPlan() };
}) satisfies PageServerLoad;

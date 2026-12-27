import { recordToShow } from '#lib/fork/screens/recordToShow.js';
import { BASE_API_URL } from '#lib/utils/constants.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const { params, fetch } = event;
	const dashboardResponse = await fetch(`${BASE_API_URL}/journeys/${params.id}/dashboard/`);

	const dashboard = await recordToShow(dashboardResponse, event);

	return {
		journey: dashboard.journey,
		steps: dashboard.steps,
		stats: dashboard.stats,
		title: 'journeyDashboard'
	};
};

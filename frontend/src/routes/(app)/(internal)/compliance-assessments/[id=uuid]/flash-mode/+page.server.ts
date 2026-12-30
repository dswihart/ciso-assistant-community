import { BASE_API_URL } from '#lib/utils/constants.js';
import { recordToShow } from '#lib/fork/screens/recordToShow.js';
import type { PageServerLoad } from './$types';
import type { Actions } from '@sveltejs/kit';

export const load = (async (event) => {
	const { fetch, params } = event;
	const URLModel = 'compliance-assessments';
	const endpoint = `${BASE_API_URL}/${URLModel}/${params.id}/`;

	const [res, ...parts] = await Promise.all(
		[endpoint, `${endpoint}requirements_list/?assessable=True`].map((endpoint) => fetch(endpoint))
	);
	const compliance_assessment = await recordToShow(res, event, { parts });
	const flashMode = await parts[0].json();

	const requirement_assessments = flashMode.requirement_assessments;
	const requirements = flashMode.requirements;

	return {
		URLModel,
		compliance_assessment,
		requirement_assessments,
		requirements,
		submittedIds: flashMode.submitted_ids ?? [],
		title: 'flashMode'
	};
}) satisfies PageServerLoad;

export const actions: Actions = {
	updateRequirementAssessment: async (event) => {
		const data = await event.request.json();
		const value: { id: string; result?: string; observation?: string } = data;
		const URLModel = 'requirement-assessments';
		const endpoint = `${BASE_API_URL}/${URLModel}/${value.id}/`;

		const requestInitOptions: RequestInit = {
			method: 'PATCH',
			body: JSON.stringify(value)
		};

		const res = await event.fetch(endpoint, requestInitOptions);
		return { status: res.status, body: await res.json() };
	}
};

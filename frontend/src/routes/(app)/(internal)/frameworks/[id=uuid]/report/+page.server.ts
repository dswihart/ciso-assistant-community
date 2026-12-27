import { recordToShow } from '#lib/fork/screens/recordToShow.js';
import { BASE_API_URL } from '#lib/utils/constants.js';
import { m } from '#paraglide/messages.js'; // fork
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load = (async (event) => {
	const { fetch, params, url } = event;
	// fork: the report below comes later, when this can no longer lead to the list.
	const { name } = await recordToShow(
		await fetch(`${BASE_API_URL}/frameworks/${params.id}/`),
		event
	);
	const ig = url.searchParams.get('implementation_group');
	const campaign = url.searchParams.get('campaign');
	const statuses = url.searchParams.get('statuses');
	const reportUrl = new URL(`${BASE_API_URL}/frameworks/${params.id}/report/`);
	if (ig) reportUrl.searchParams.set('implementation_group', ig);
	if (campaign) reportUrl.searchParams.set('campaign', campaign);
	if (statuses) reportUrl.searchParams.set('statuses', statuses);

	// Stream the report so the page shell can render immediately with a
	// spinner; the body fills in once the API responds. For large frameworks
	// this avoids a multi-second blank screen.
	const reportPromise = fetch(reportUrl.toString()).then(async (res) => {
		if (!res.ok) {
			throw error(res.status, `Failed to load framework report (${res.status})`);
		}
		return res.json();
	});

	return {
		title: `${name} · ${m.frameworkReport()}`, // fork: the words of its path line
		stream: { report: reportPromise }
	};
}) satisfies PageServerLoad;

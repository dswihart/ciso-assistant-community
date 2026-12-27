import { BASE_API_URL } from '#lib/utils/constants.js';
import { recordToShow } from '#lib/fork/screens/recordToShow.js';
import type { PageServerLoad } from './$types';

export const load = (async (event) => {
	const { fetch, params } = event;
	const URLModel = 'frameworks';
	const endpoint = `${BASE_API_URL}/${URLModel}/${params.id}/`;

	const [res, treeRes] = await Promise.all([
		fetch(endpoint),
		fetch(`${BASE_API_URL}/${URLModel}/${params.id}/tree/`)
	]);
	const framework = await recordToShow(res, event, { parts: [treeRes] });
	const tree = await treeRes.json();

	return { URLModel, framework, tree, title: framework.name };
}) satisfies PageServerLoad;

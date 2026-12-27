import { isMissing } from '#lib/fork/screens/refusedPart.js';
import { BASE_API_URL } from '#lib/utils/constants.js';
import { discardBody } from '#lib/utils/responses.js';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

async function proxyRequest(event: Parameters<RequestHandler>[0], init: RequestInit, query = '') {
	const endpoint = `${BASE_API_URL}/compliance-assessments/${event.params.id}/suggestions/applied-controls/${query}`;
	const res = await event.fetch(endpoint, init);

	if (!res.ok) {
		if (await isMissing(res, `compliance-assessments/${event.params.id}`, event.fetch)) {
			await discardBody(res);
			error(404, 'Not found');
		}
		// fork: a refusal can come without a text or with a web page.
		const response = await res.json().catch(() => null);
		console.error(response);
		return new Response(JSON.stringify(response), {
			status: res.status,
			headers: {
				'Content-Type': 'application/json'
			}
		});
	}

	return new Response(await res.text(), {
		status: res.status,
		headers: {
			'Content-Type': res.headers.get('Content-Type') ?? 'application/json'
		}
	});
}

export const GET: RequestHandler = async (event) => {
	return proxyRequest(event, { method: 'GET' }, '?dry_run=true');
};

export const POST: RequestHandler = async (event) => {
	const body = await event.request.text();
	return proxyRequest(event, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body
	});
};

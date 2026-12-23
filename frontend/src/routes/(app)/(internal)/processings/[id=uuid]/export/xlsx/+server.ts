import { BASE_API_URL } from '#lib/utils/constants.js';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { sayWhenShut } from '#lib/fork/screens/shutExport.js'; // fork

export const GET: RequestHandler = async ({ fetch, params, cookies }) => {
	const endpoint = `${BASE_API_URL}/privacy/processings/${params.id}/export-xlsx/`;

	const res = await fetch(endpoint);
	await sayWhenShut(res, cookies, `/processings/${params.id}`);
	if (!res.ok) {
		error(400, 'Error fetching the Excel file');
	}

	const contentDisposition =
		res.headers.get('Content-Disposition') ?? `attachment; filename="processing-${params.id}.xlsx"`;

	return new Response(await res.blob(), {
		headers: {
			'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			'Content-Disposition': contentDisposition
		}
	});
};

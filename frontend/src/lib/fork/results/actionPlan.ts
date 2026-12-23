import { error, json } from '@sveltejs/kit';
import { BASE_API_URL } from '#lib/utils/constants.js';

const PARTS = `${BASE_API_URL}/resilience/asset-assessments/`;
// The backend takes about 4000 characters in one address, and an id has 36.
const MOST = 90;

type Fetch = typeof fetch;

async function read(fetch: Fetch, address: string) {
	const res = await fetch(address);
	if (!res.ok) error(res.status === 404 ? 404 : 502, 'This could not be loaded.');
	return res.json();
}

/** The controls that are linked to the parts of an impact analysis, each one once. */
export function controlsOf(parts: { associated_controls?: { id?: string }[] }[]): string[] {
	const ids = parts.flatMap((part) => (part.associated_controls ?? []).map(({ id }) => id));
	return [...new Set(ids.filter((id) => id !== undefined))].sort();
}

export async function planOfAnalysis(fetch: Fetch, id: string) {
	// One after the other: the list calls an unknown id a bad request, not a missing record.
	const record = await read(fetch, `${BASE_API_URL}/resilience/business-impact-analysis/${id}/`);
	const parts = await read(fetch, `${PARTS}?bia=${id}`);
	return { record, controls: controlsOf(parts.results) };
}

export async function planOfAsset(fetch: Fetch, id: string) {
	const record = await read(fetch, `${PARTS}${id}/`);
	return { record, controls: controlsOf([record]) };
}

/** The rows of the table: the controls with these ids. */
export async function controlRows(fetch: Fetch, controls: string[], query: URLSearchParams) {
	// No control is linked, so the table is empty.
	if (!controls.length) return json({ count: 0, next: null, previous: null, results: [] });
	const asked = new URLSearchParams(query);
	asked.set('id', controls.slice(0, MOST).join(','));
	return json(await read(fetch, `${BASE_API_URL}/applied-controls/?${asked}`));
}

/** How many controls the table leaves out. */
export const leftOut = (controls: string[]) => Math.max(0, controls.length - MOST);

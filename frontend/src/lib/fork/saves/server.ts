// The server's part of a save (AD-13): fetch the version tag, and send only what was changed.
// `onlyChanged` and `savedVersion` are the two calls that the hooks in upstream's files make.

import { BASE_API_URL } from '#lib/utils/constants.js';
import type { RequestEvent } from '@sveltejs/kit';
import { CHANGED, VERSION } from './fields';

export type SavedVersion = { id: string; version: string };
/** New records that a dialog has linked to the record of the page. `stored` is the whole list. */
export type Linked = { field: string; ids: string[]; stored?: string[]; version?: string };

const HEADER = 'X-Guard-Version';

// These go along although nobody changed them. The backend compares the first one itself, and it
// works the second one out anew when a save comes without it.
const ALWAYS: Record<string, string[]> = {
	'risk-acceptances': ['justification'],
	'pmbok/accreditations': ['expiry_date']
};
// A move to another domain is checked against the custom fields, and against the perimeter, which
// has a domain of its own. Both are taken from what is sent.
const WITH_FOLDER = ['custom_fields', 'perimeter'];
// The backend compares these with each other, but only those that are sent. So when one of them
// was changed, all of them go along. When none was changed, none goes, and none can conflict.
// A risk without a reference ID gets the next free one, but only when a save also names the record
// that it belongs to. And a save that names this record without the ID gives a new ID.
const TOGETHER: Record<string, string[]> = {
	'risk-scenarios': ['ref_id', 'risk_assessment'],
	'crq/quantitative-risk-scenarios': ['ref_id', 'quantitative_risk_study'],
	'crq/quantitative-risk-hypotheses': [
		'ref_id',
		'risk_stage',
		'quantitative_risk_scenario',
		'is_selected'
	],
	'metrology/dashboard-widgets': ['position_x', 'width', 'height']
};
// Here the backend needs the whole form.
const WHOLE = ['service-accounts'];

/** The address of a record, without what stands before and after it. */
function recordAt(url: string): { at: string; id: string } | undefined {
	const parts = url.slice(BASE_API_URL.length).split('?')[0].split('/').filter(Boolean);
	if (parts.at(-1) === 'object') parts.pop();
	const id = parts.pop();
	return url.startsWith(BASE_API_URL) && id && parts.length
		? { at: parts.join('/'), id }
		: undefined;
}

/**
 * The version tag of a record. Ask for it before the record itself, so that a change in between
 * is noticed. Without guard in the backend there is no tag, and saving works as before.
 */
export async function savedVersion(
	fetch: RequestEvent['fetch'],
	endpoint: string
): Promise<SavedVersion | undefined> {
	const record = recordAt(endpoint);
	if (!record) return undefined;
	try {
		const query = new URLSearchParams({ at: record.at, ids: record.id });
		const response = await fetch(`${BASE_API_URL}/guard/versions/?${query}`);
		const version = response.ok && (await response.json()).versions?.[record.id];
		return version ? { id: record.id, version } : undefined;
	} catch {
		return undefined;
	}
}

/**
 * The same event, but its `fetch` cuts the save of this record down to the changed fields and
 * adds the version tag. A form that does not say what was changed is sent as before.
 */
export async function onlyChanged<Event extends RequestEvent>(
	event: Event,
	posted?: FormData
): Promise<Event> {
	const form = posted ?? (await event.request.clone().formData());
	const changed = namesIn(form.get(CHANGED));
	const id = event.url.searchParams.get('id') || event.params.id;
	if (!changed || !id) return event;

	const cut: typeof event.fetch = (input, init) => {
		const record = typeof input === 'string' ? recordAt(input) : undefined;
		const isTheSave =
			record?.id === id &&
			(init?.method === 'PUT' || init?.method === 'PATCH') &&
			typeof init.body === 'string';
		if (!isTheSave) return event.fetch(input, init);

		const headers = new Headers(init.headers);
		const version = versionIn(form.get(VERSION), id);
		if (version) headers.set(HEADER, version);
		if (WHOLE.includes(record.at)) return event.fetch(input, { ...init, headers });

		const together = TOGETHER[record.at] ?? [];
		const send = new Set([
			...changed,
			...(ALWAYS[record.at] ?? []),
			...(changed.includes('folder') ? WITH_FOLDER : []),
			...(together.some((name) => changed.includes(name)) ? together : [])
		]);
		const fields = Object.entries(JSON.parse(init.body as string)).filter(([name]) =>
			send.has(name)
		);
		return event.fetch(input, {
			...init,
			method: 'PATCH',
			headers,
			body: JSON.stringify(Object.fromEntries(fields))
		});
	};
	return Object.create(event, { fetch: { value: cut, enumerable: true } });
}

/**
 * A dialog has made new records and linked them to the record of the page, and the page is not
 * loaded again. This goes back with the answer, so that SavedVersion.svelte knows what is stored.
 */
export async function nowLinked(
	fetch: RequestEvent['fetch'],
	endpoint: string,
	field: string,
	ids: string[]
): Promise<Linked> {
	// The tag first, so that a change in between is noticed.
	const saved = await savedVersion(fetch, endpoint);
	try {
		const response = await fetch(`${endpoint}object/`);
		const stored = response.ok && (await response.json())[field];
		if (Array.isArray(stored)) {
			const linked = ids.filter((id) => stored.includes(id));
			return { field, ids: linked, stored, version: saved?.version };
		}
	} catch {
		// The new records are saved, whatever happens here.
	}
	return { field, ids };
}

/** What a dialog of the requirement page hands back: the new record, or the refusal as it came. */
export async function madeOrRefused(event: RequestEvent, result: any, name: string, field: string) {
	if (!result.form) return result;
	const id = result.form.message?.object?.id;
	const endpoint = `${BASE_API_URL}/requirement-assessments/${event.params.id}/`;
	return {
		form: result.form,
		[name]: id,
		...(id && { linked: await nowLinked(event.fetch, endpoint, field, [id]) })
	};
}

function namesIn(value: FormDataEntryValue | null): string[] | undefined {
	try {
		const names = JSON.parse(String(value));
		return Array.isArray(names) ? names.map(String) : undefined;
	} catch {
		return undefined;
	}
}

// A form in a dialog can stand on the page of another record.
function versionIn(value: FormDataEntryValue | null, id: string): string | undefined {
	return typeof value === 'string' && value.startsWith(`${id}.`) ? value : undefined;
}

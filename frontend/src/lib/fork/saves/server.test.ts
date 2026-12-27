import { describe, expect, it, vi } from 'vitest';
import { BASE_API_URL } from '#lib/utils/constants.js';
import { CHANGED, VERSION } from './fields';
import { fail } from '@sveltejs/kit';
import { madeOrRefused, nowLinked, onlyChanged, savedVersion } from './server';

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function eventWith(fields: Record<string, string>, id = ID) {
	const form = new FormData();
	Object.entries(fields).forEach(([name, value]) => form.set(name, value));
	const fetch = vi.fn(async () => answer({}));
	const url = new URL(`http://localhost/risk-scenarios/${id}/edit`);
	const request = new Request(url, { method: 'POST', body: form });
	return { event: { fetch, url, params: { id }, request } as any, form, fetch };
}

function sent(fetch: ReturnType<typeof vi.fn>) {
	const [url, init] = fetch.mock.calls.at(-1)!;
	const headers = new Headers(init.headers);
	return {
		url,
		method: init.method,
		body: JSON.parse(init.body),
		version: headers.get('X-Guard-Version')
	};
}

const save = (event: any, at: string, body: object, method = 'PUT') =>
	event.fetch(`${BASE_API_URL}/${at}/`, { method, body: JSON.stringify(body) });

describe('onlyChanged', () => {
	const form = { [CHANGED]: '["name"]', [VERSION]: `${ID}.7.name:abc` };

	it('sends the changed fields and the tag', async () => {
		const { event, fetch } = eventWith(form);
		await save(await onlyChanged(event), `risk-scenarios/${ID}`, { name: 'Fire', status: 'open' });
		expect(sent(fetch)).toMatchObject({
			method: 'PATCH',
			body: { name: 'Fire' },
			version: `${ID}.7.name:abc`
		});
	});

	it('leaves the form readable for the code after it', async () => {
		const { event } = eventWith({ ...form, name: 'Fire' });
		const wrapped = await onlyChanged(event);
		expect((await wrapped.request.formData()).get('name')).toBe('Fire');
	});

	it('sends everything when the form does not say what was changed', async () => {
		const { event, fetch } = eventWith({ name: 'Fire' });
		await save(await onlyChanged(event), `risk-scenarios/${ID}`, { name: 'Fire', status: 'open' });
		expect(sent(fetch)).toMatchObject({
			method: 'PUT',
			body: { name: 'Fire', status: 'open' },
			version: null
		});
	});

	it('leaves other records and new records alone', async () => {
		const { event, fetch } = eventWith(form);
		const wrapped = await onlyChanged(event);
		await save(wrapped, `applied-controls/${OTHER}`, { a: 1 }, 'PATCH');
		expect(sent(fetch)).toMatchObject({ body: { a: 1 }, version: null });
		await save(wrapped, 'applied-controls', { a: 1 }, 'POST');
		expect(sent(fetch)).toMatchObject({ method: 'POST', body: { a: 1 }, version: null });
	});

	it('does not send the tag of another record', async () => {
		const { event, fetch } = eventWith({ ...form, [VERSION]: `${OTHER}.7.name:abc` });
		await save(await onlyChanged(event), `risk-scenarios/${ID}`, { name: 'Fire' });
		expect(sent(fetch).version).toBeNull();
	});

	it('always sends the justification of a risk acceptance', async () => {
		const { event, fetch } = eventWith(form);
		const body = { name: 'A', justification: 'Because', description: 'x' };
		await save(await onlyChanged(event), `risk-acceptances/${ID}`, body);
		expect(sent(fetch).body).toEqual({ name: 'A', justification: 'Because' });
	});

	it('always sends the end date of an accreditation, or the backend works it out anew', async () => {
		const { event, fetch } = eventWith(form);
		const body = { name: 'A', expiry_date: '2027-01-01', duration_months: 12 };
		await save(await onlyChanged(event), `pmbok/accreditations/${ID}`, body);
		expect(sent(fetch).body).toEqual({ name: 'A', expiry_date: '2027-01-01' });
	});

	it('sends what belongs to a domain together with a new domain', async () => {
		const { event, fetch } = eventWith({ ...form, [CHANGED]: '["folder"]' });
		const body = { name: 'A', folder: OTHER, custom_fields: { a: 1 }, perimeter: null };
		await save(await onlyChanged(event), `risk-assessments/${ID}`, body);
		expect(sent(fetch).body).toEqual({
			folder: OTHER,
			custom_fields: { a: 1 },
			perimeter: null
		});
	});

	it('sends the place and the size of a widget together', async () => {
		const { event, fetch } = eventWith({ ...form, [CHANGED]: '["position_x"]' });
		const body = { title: 'A', position_x: 8, width: 4, height: 2 };
		await save(await onlyChanged(event), `metrology/dashboard-widgets/${ID}`, body);
		expect(sent(fetch).body).toEqual({ position_x: 8, width: 4, height: 2 });
	});

	it.each([
		['risk-scenarios', 'risk_assessment'],
		['crq/quantitative-risk-scenarios', 'quantitative_risk_study']
	])('sends what a new reference ID is worked out from, for %s', async (at, parent) => {
		const { event, fetch } = eventWith({ ...form, [CHANGED]: '["ref_id"]' });
		const body = { name: 'A', ref_id: '', [parent]: OTHER };
		await save(await onlyChanged(event), `${at}/${ID}`, body);
		expect(sent(fetch).body).toEqual({ ref_id: '', [parent]: OTHER });
	});

	describe('of a risk hypothesis', () => {
		const at = `crq/quantitative-risk-hypotheses/${ID}`;
		const together = {
			ref_id: 'H.01',
			risk_stage: 'residual',
			quantitative_risk_scenario: OTHER,
			is_selected: true
		};

		it.each(Object.keys(together))('sends all that is checked together, for %s', async (field) => {
			const { event, fetch } = eventWith({ ...form, [CHANGED]: JSON.stringify([field]) });
			await save(await onlyChanged(event), at, { name: 'A', ...together });
			expect(sent(fetch)).toMatchObject({ method: 'PATCH', version: `${ID}.7.name:abc` });
			expect(sent(fetch).body).toEqual(together);
		});

		it('sends none of it for another field, so there is no false conflict', async () => {
			const { event, fetch } = eventWith(form);
			await save(await onlyChanged(event), at, { name: 'A', ...together });
			expect(sent(fetch).body).toEqual({ name: 'A' });
		});
	});

	it('sends a service account whole, with the tag', async () => {
		const { event, fetch } = eventWith(form);
		await save(await onlyChanged(event), `service-accounts/${ID}`, { name: 'A', role: 'b' });
		expect(sent(fetch)).toMatchObject({ method: 'PUT', body: { name: 'A', role: 'b' } });
		expect(sent(fetch).version).toBeTruthy();
	});
});

describe('savedVersion', () => {
	it('asks for the tag of the record', async () => {
		const fetch = vi.fn(async () => answer({ versions: { [ID]: 'tag' } }));
		const found = await savedVersion(
			fetch as any,
			`${BASE_API_URL}/ebios-rm/studies/${ID}/object/`
		);
		expect(found).toEqual({ id: ID, version: 'tag' });
		expect(fetch.mock.calls[0]).toEqual([
			`${BASE_API_URL}/guard/versions/?at=ebios-rm%2Fstudies&ids=${ID}`
		]);
	});

	it.each([
		['a backend without guard', async () => answer({}, 404)],
		['a record without a tag', async () => answer({ versions: {} })],
		['a backend that is down', async () => Promise.reject(new Error('down'))]
	])('gives nothing for %s', async (_, fetch) => {
		const url = `${BASE_API_URL}/risk-scenarios/${ID}/object/`;
		expect(await savedVersion(fetch as any, url)).toBeUndefined();
	});
});

describe('nowLinked', () => {
	const at = `${BASE_API_URL}/risk-scenarios/${ID}/`;
	const backend = (stored: unknown, status = 200) =>
		vi.fn(async (url: string) =>
			url.includes('/guard/versions/')
				? answer({ versions: { [ID]: 'fresh' } })
				: answer({ assets: stored }, status)
		);

	it('hands back the new link, what is stored now, and the tag from before that', async () => {
		const fetch = backend(['a', OTHER]);
		expect(await nowLinked(fetch as any, at, 'assets', [OTHER])).toEqual({
			field: 'assets',
			ids: [OTHER],
			stored: ['a', OTHER],
			version: 'fresh'
		});
		expect(fetch.mock.calls.map(([url]) => url)).toEqual([
			expect.stringContaining('/guard/versions/'),
			`${at}object/`
		]);
	});

	it('leaves out a new record that the dialog has not linked', async () => {
		expect((await nowLinked(backend(['a']) as any, at, 'assets', [OTHER])).ids).toEqual([]);
	});

	it.each([
		['answers with an error', backend(null, 503)],
		['cannot be reached', vi.fn(async () => Promise.reject(new Error('down')))]
	])('does not turn a good save into an error when the backend %s', async (_, fetch) => {
		expect(await nowLinked(fetch as any, at, 'assets', [OTHER])).toEqual({
			field: 'assets',
			ids: [OTHER]
		});
	});
});

describe('a dialog of the requirement page', () => {
	const event = {
		params: { id: ID },
		fetch: vi.fn(async (url: string) =>
			url.includes('/guard/versions/')
				? answer({ versions: { [ID]: 'fresh' } })
				: answer({ evidences: [OTHER] })
		)
	} as any;

	it('hands back the new record and its link', async () => {
		const form = { message: { object: { id: OTHER } } };
		expect(await madeOrRefused(event, { form }, 'newEvidence', 'evidences')).toEqual({
			form,
			newEvidence: OTHER,
			linked: { field: 'evidences', ids: [OTHER], stored: [OTHER], version: 'fresh' }
		});
	});

	it('hands on a refusal, so that the dialog can show the reason', async () => {
		const refusal = fail(400, { form: { errors: { non_field_errors: ['Locked.'] } } });
		expect(await madeOrRefused(event, refusal, 'newEvidence', 'evidences')).toBe(refusal);
	});
});

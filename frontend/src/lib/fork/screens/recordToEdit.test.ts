import { redirect } from '@sveltejs/kit';
import { beforeEach, expect, it, vi } from 'vitest';

const setFlash = vi.hoisted(() => vi.fn());
vi.mock('sveltekit-flash-message/server', () => ({ setFlash }));
// The generated translations are tens of MB.
vi.mock('#paraglide/messages.js', () => {
	const messages: object = new Proxy(
		{},
		{
			has: (_, key) => typeof key === 'string' && key !== 'then',
			get: (_, key) =>
				typeof key !== 'string' || key === 'then' ? undefined : key === 'm' ? messages : () => key
		}
	);
	return messages;
});

import { load as every } from '../../../routes/(app)/(internal)/[model=urlmodel]/[id=uuid]/edit/+layout.server.js';
import { load as study } from '../../../routes/(app)/(internal)/ebios-rm/[id=uuid]/workshop-1/ebios-rm-study/edit/+page.server.js';
import { load as risk } from '../../../routes/(app)/(internal)/risk-scenarios/[id=uuid]/edit/+page.server.js';
import { load as roTo } from '../../../routes/(app)/(internal)/ro-to/[id=uuid]/edit/+page.server.js';
import { load as stakeholder } from '../../../routes/(app)/(internal)/stakeholders/[id=uuid]/edit/+page.server.js';
import { load as user } from '../../../routes/(app)/(internal)/users/[id=uuid]/edit/+page.server.js';
import { load as secondFactor } from '../../../routes/(app)/(internal)/users/[id=uuid]/edit/disable-mfa/+page.server.js';
import { load as password } from '../../../routes/(app)/(internal)/users/[id=uuid]/edit/set-password/+page.server.js';
import { load as thirdParty } from '../../../routes/(app)/(third-party)/[model=thirdparty_urlmodels]/[id=uuid]/edit/+layout.server.js';
import { load as requirement } from '../../../routes/(app)/(third-party)/requirement-assessments/[id=uuid]/edit/+page.server.js';

const id = '3f0a4a1e-6d1c-4b0e-9f0e-0a4b8f6f1c11';
// What the server sends for a record without a form: a web page, and not JSON.
const webPage = (status: number) =>
	new Response('<!doctype html><title>Server Error</title>', {
		status,
		headers: { 'content-type': 'text/html' }
	});
const refusal = (status: number) => Response.json({ detail: 'No.' }, { status });

/** Opens an edit page. The answer is the place it leads to, or what the page gets. */
async function open(
	load: any,
	path: string,
	answer: (address: string) => Response,
	{
		focus = '',
		flags = {} as Record<string, boolean>,
		parent = async () => ({}),
		person = { id: 'user' } as object
	} = {}
) {
	try {
		return await load({
			params: { id, model: path.split('/')[1] },
			parent,
			url: new URL(path, 'https://localhost'),
			cookies: { get: (name: string) => (name === 'focus_folder_id' ? focus : undefined) },
			locals: { getFeatureFlags: async () => flags, getUser: async () => person },
			fetch: async (address: string) =>
				address.includes(`/${id}/`) ? answer(address) : Response.json({ results: [] })
		});
	} catch (thrown: any) {
		if (thrown?.status === 302) return thrown.location;
		throw thrown;
	}
}

beforeEach(() => void setFlash.mockReset());

it.each([
	'actors',
	'commitments',
	'entity-tier-changes',
	'solution-tier-changes',
	'dpia-requirement-changes',
	'library-filtering-labels'
])('does not ask the server for the form of %s, which it does not have', async (model) => {
	const asked: string[] = [];
	const answer = (address: string) => {
		asked.push(address);
		return Response.json({ id });
	};
	expect(await open(every, `/${model}/${id}/edit`, answer)).toBe(`/${model}/${id}`);
	expect(asked.length).toBeGreaterThan(0);
	expect(asked.filter((address) => address.endsWith('/object/'))).toEqual([]);
	expect(setFlash.mock.calls[0][0].message).toBe('forkNotForEditing');
});

it('asks the server for the form of a record that has one', async () => {
	const asked: string[] = [];
	const answer = (address: string) => {
		asked.push(address);
		return Response.json({ id, name: 'Head office', folder: id });
	};
	await open(every, `/perimeters/${id}/edit`, answer);
	expect(asked.some((address) => address.endsWith(`/perimeters/${id}/object/`))).toBe(true);
});

it('says when a record without a form is gone', async () => {
	expect(await open(every, `/actors/${id}/edit`, () => refusal(404))).toBe('/actors');
	expect(setFlash.mock.calls[0][0].message).toBe('objectNotFound');
});

it.each([
	'actors',
	'commitments',
	'entity-tier-changes',
	'solution-tier-changes',
	'dpia-requirement-changes',
	'library-filtering-labels'
])('leads from the edit page of %s to the record, which has no form', async (model) => {
	expect(await open(every, `/${model}/${id}/edit`, () => webPage(500))).toBe(`/${model}/${id}`);
	expect(setFlash.mock.calls).toEqual([
		[expect.objectContaining({ type: 'warning', message: 'forkNotForEditing' }), expect.anything()]
	]);
});

const pages: [string, any, string][] = [
	['every record', every, `/assets/${id}`],
	['an evidence', thirdParty, `/evidences/${id}`],
	['a requirement', requirement, `/requirement-assessments/${id}`],
	['a risk', risk, `/risk-scenarios/${id}`],
	['a stakeholder', stakeholder, `/stakeholders/${id}`],
	['a pair of the EBIOS RM study', roTo, `/ro-to/${id}`],
	['an EBIOS RM study', study, `/ebios-rm/${id}/workshop-1/ebios-rm-study`],
	['a user', user, `/users/${id}`]
];

it.each(pages)('the edit page of %s says when the record is gone', async (_, load, record) => {
	const list = `/${record.split('/')[1]}`;
	expect(await open(load, `${record}/edit?next=/`, () => refusal(404))).toBe(list);
	expect(setFlash).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ message: 'objectNotFound' }),
		expect.anything()
	);
});

it.each(pages)('the edit page of %s shows no form after a refusal', async (_, load, record) => {
	expect(await open(load, `${record}/edit`, () => refusal(403))).toBe(record);
	expect(setFlash).toHaveBeenCalledOnce();
});

it.each(pages)('the edit page of %s tells a failure from a refusal', async (_, load, record) => {
	for (const status of [429, 500, 502, 503])
		await expect(open(load, `${record}/edit`, () => webPage(status))).rejects.toMatchObject({
			status,
			body: { message: 'This could not be loaded.' }
		});
	expect(setFlash).not.toHaveBeenCalled();
});

it.each([
	['password', password, 'set-password'],
	['second factor', secondFactor, 'disable-mfa']
])('the page for the %s of a user asks for the right to change users', async (_, load, page) => {
	const path = `/users/${id}/edit/${page}`;
	const shown = () => Response.json({ id, email: 'a@example.com' });
	const holds = (right: string) => ({
		person: { root_folder_id: id, permission_sets: [[right]], domain_permissions: { [id]: 0 } }
	});
	expect(await open(load, path, shown, holds('change_user'))).toHaveProperty('title');
	expect(setFlash).not.toHaveBeenCalled();
	expect(await open(load, path, shown, holds('view_user'))).toBe(`/users/${id}`);
	expect(setFlash.mock.calls[0][0].message).toBe('forkNotForEditing');
});

it.each(pages)(
	'the edit page of %s says nothing on the way to the second factor',
	async (_, load, record) => {
		const parent = async () => redirect(302, '/setup-mfa');
		for (const status of [403, 404])
			expect(await open(load, `${record}/edit`, () => refusal(status), { parent })).toBe(
				'/setup-mfa'
			);
		expect(setFlash).not.toHaveBeenCalled();
	}
);

it.each([
	'asset-capabilities',
	'quick-forms',
	'responsibility-assignments',
	'responsibility-roles'
])('shows no form for %s, which the server only reads', async (model) => {
	expect(await open(every, `/${model}/${id}/edit`, () => Response.json({ id }))).toBe(
		`/${model}/${id}`
	);
	expect(setFlash.mock.calls[0][0].message).toBe('forkNotForEditing');
});

it('shows no form for the library labels, which have none in the app', async () => {
	const label = () => Response.json({ id, label: 'ISO' });
	expect(await open(every, `/library-filtering-labels/${id}/edit`, label)).toBe(
		`/library-filtering-labels/${id}`
	);
});

it('says when the record is only outside of the chosen domain', async () => {
	const elsewhere = { focus: id, flags: { focus_mode: true } };
	expect(await open(every, `/assets/${id}/edit`, () => refusal(404), elsewhere)).toBe('/assets');
	expect(setFlash.mock.calls[0][0].message).toBe('objectNotReachableFromCurrentFocus');
});

it('gives the form of a record that can be edited', async () => {
	const record = { id, name: 'Head office', description: null, folder: id };
	const page = await open(every, `/perimeters/${id}/edit`, () => Response.json(record));
	expect(page.object).toEqual(record);
	expect(page.form.data).toMatchObject({ name: 'Head office', folder: id });
	expect(setFlash).not.toHaveBeenCalled();
});

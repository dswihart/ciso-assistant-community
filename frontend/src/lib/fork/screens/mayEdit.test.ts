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

import { recordToEdit } from './recordToEdit';

const id = '3f0a4a1e-6d1c-4b0e-9f0e-0a4b8f6f1c11';
const [root, here, elsewhere] = ['root', 'here', 'elsewhere'];

/** A person with these rights in each domain, as the server sends them. */
const person = (rights: Record<string, string[]>) => ({
	root_folder_id: root,
	permission_sets: Object.values(rights),
	domain_permissions: Object.fromEntries(Object.keys(rights).map((domain, i) => [domain, i]))
});
const reader = person({
	[root]: ['view_asset'],
	[here]: ['view_asset'],
	[elsewhere]: ['view_asset']
});

let asked: string[];
beforeEach(() => {
	setFlash.mockReset();
	asked = [];
});

/** Opens the edit page of a record: "form", or the address that it leads to. */
async function open(
	record: string,
	user: unknown,
	object: Record<string, unknown>,
	shown: () => Response = () => Response.json(object)
) {
	const event: any = {
		params: { id },
		parent: async () => ({}),
		url: new URL(`${record}/edit`, 'https://localhost'),
		cookies: { get: () => undefined },
		locals: { getUser: async () => user, getFeatureFlags: async () => ({}) },
		fetch: async (address: string) => {
			asked.push(address);
			return shown();
		}
	};
	try {
		expect(await recordToEdit(Response.json(object), event)).toEqual(object);
		expect(setFlash).not.toHaveBeenCalled();
		return 'form';
	} catch (thrown: any) {
		if (thrown?.status !== 302) throw thrown;
		expect(setFlash.mock.calls).toEqual([
			[
				expect.objectContaining({ type: 'warning', message: 'forkNotForEditing' }),
				expect.anything()
			]
		]);
		return thrown.location;
	}
}

it.each([
	`/assets/${id}`,
	`/evidences/${id}`,
	`/requirement-assessments/${id}`,
	`/risk-scenarios/${id}`,
	`/stakeholders/${id}`,
	`/ro-to/${id}`,
	`/ebios-rm/${id}/workshop-1/ebios-rm-study`,
	`/users/${id}`,
	`/folders/${id}`
])('leads somebody who may only read from the edit page to %s', async (record) => {
	expect(await open(record, reader, { id, folder: here })).toBe(record);
});

it('asks for the right in the domain of the record', async () => {
	const editor = person({ [root]: ['view_asset'], [here]: ['view_asset', 'change_asset'] });
	expect(await open(`/assets/${id}`, editor, { folder: here })).toBe('form');
	// A page that opens needs no second request.
	expect(asked).toEqual([]);
	expect(await open(`/assets/${id}`, editor, { folder: root })).toBe(`/assets/${id}`);
	setFlash.mockReset();
	expect(await open(`/assets/${id}`, editor, { folder: elsewhere })).toBe(`/assets/${id}`);
});

it('opens a record of the global domain for whoever may change it', async () => {
	const editor = person({ [root]: ['change_threat'] });
	expect(await open(`/threats/${id}`, editor, { folder: { id: root, str: 'Global' } })).toBe(
		'form'
	);
});

it('takes the domain from the record as it is shown when the form has none', async () => {
	const editor = person({ [here]: ['change_stakeholder'], [elsewhere]: ['view_stakeholder'] });
	const shown = (folder: string) => () => Response.json({ folder: { id: folder } });
	expect(await open(`/stakeholders/${id}`, editor, {}, shown(here))).toBe('form');
	expect(asked).toEqual([expect.stringContaining(`/api/ebios-rm/stakeholders/${id}/`)]);
	expect(await open(`/stakeholders/${id}`, editor, {}, shown(elsewhere))).toBe(
		`/stakeholders/${id}`
	);
});

it('opens a record without any domain for whoever may change one somewhere', async () => {
	const editor = person({ [root]: [], [here]: ['change_solution'] });
	expect(await open(`/solutions/${id}`, editor, { provider_entity: 'a' })).toBe('form');
	expect(await open(`/solutions/${id}`, reader, { provider_entity: 'a' })).toBe(`/solutions/${id}`);
});

it('knows a domain by its own right', async () => {
	const manager = person({ [root]: ['view_folder'], [id]: ['change_folder'] });
	expect(await open(`/folders/${id}`, manager, { id, parent_folder: root })).toBe('form');
});

it.each(['change_policy', 'change_appliedcontrol'])('opens a policy with %s', async (right) => {
	expect(await open(`/policies/${id}`, person({ [here]: [right] }), { folder: here })).toBe('form');
});

it('lets a vendor fill in the own audit and nothing else', async () => {
	const vendor = person({
		[here]: ['view_evidence', 'change_evidence', 'change_requirementassessment']
	});
	const record = { id, folder: { id: here, str: 'Vendor' } };
	expect(await open(`/requirement-assessments/${id}`, vendor, record)).toBe('form');
	expect(await open(`/evidences/${id}`, vendor, { folder: here })).toBe('form');
	expect(await open(`/compliance-assessments/${id}`, vendor, { folder: here })).toBe(
		`/compliance-assessments/${id}`
	);
});

it.each([
	['the person', undefined, undefined],
	['the rights', { id: 'a' }, undefined],
	['the record', reader, () => Response.json({}, { status: 403 })],
	['the server', reader, () => Promise.reject(new Error('gone')) as never]
])('opens the form when %s cannot be asked', async (_, user, shown) => {
	expect(await open(`/assets/${id}`, user, { folder: here }, shown)).toBe('form');
});

it('shows no form for a record of a library, not even to an administrator', async () => {
	const admin = person({ [root]: ['change_threat', 'change_referencecontrol'] });
	for (const model of ['threats', 'reference-controls']) {
		const own = { id, folder: root, urn: null };
		expect(await open(`/${model}/${id}`, admin, own)).toBe('form');
		const built = { ...own, urn: 'urn:intuitem:risk:threat:one' };
		expect(await open(`/${model}/${id}`, admin, built)).toBe(`/${model}/${id}`);
		setFlash.mockReset();
	}
});

it('leaves it to the server whether roles can be edited', async () => {
	const admin = person({ [root]: ['change_role'] });
	const role = { id, folder: root };
	const shown = (allow?: string) => () =>
		Response.json(role, allow ? { headers: { Allow: allow } } : {});
	expect(
		await open(`/roles/${id}`, admin, role, shown('GET, PUT, PATCH, DELETE, HEAD, OPTIONS'))
	).toBe('form');
	expect(await open(`/roles/${id}`, admin, role, shown())).toBe('form');
	expect(await open(`/roles/${id}`, admin, role, shown('GET, HEAD, OPTIONS'))).toBe(`/roles/${id}`);
	setFlash.mockReset();
	expect(await open(`/roles/${id}`, reader, role, shown('GET, PUT, PATCH'))).toBe(`/roles/${id}`);
});

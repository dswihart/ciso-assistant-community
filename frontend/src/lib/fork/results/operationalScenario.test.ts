import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('sveltekit-flash-message/server', () => ({ setFlash: vi.fn() }));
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

import { load } from '../../../routes/(app)/(internal)/operational-scenarios/[id=uuid]/+page.server.js';

const [id, study, folder] = ['1', '2', '3'].map((n) => `3f0a4a1e-6d1c-4b0e-9f0e-0a4b8f6f1c1${n}`);
const scenario = {
	id,
	str: 'Scenario',
	ebios_rm_study: { id: study },
	folder: { id: folder },
	quotation_method: 'standard'
};
const asked: string[] = [];
const open = (featureflags: Record<string, boolean>, likelihood = 200): Promise<any> =>
	load({
		params: { id },
		cookies: { get: () => undefined },
		locals: { getFeatureFlags: async () => featureflags, getUser: async () => ({ id: 'user' }) },
		fetch: async (address: string) => {
			asked.push(address);
			if (address.endsWith('/likelihood/'))
				return Response.json({ '-1': '--', '0': 'Low' }, { status: likelihood });
			return Response.json(address.endsWith(`/${id}/`) ? scenario : { count: 1, results: [] });
		}
	} as any) as Promise<any>;

beforeEach(() => void asked.splice(0));

// Records stay when a module is switched off, and a risk scenario still links to them.
it.each([
	['off', { ebiosrm: false }],
	['not named by the server', {}]
])('opens without its operating modes when the EBIOS RM module is %s', async (_, flags) => {
	const page = await open(flags);
	expect(page.data).toEqual(scenario);
	expect(page.relatedModels).toEqual({});
	expect(page.table.body).toEqual([]);
	expect(asked.filter((address) => address.endsWith('/likelihood/'))).toEqual([]);
});

it('gives the form of an operating mode its likelihoods and its method when it is on', async () => {
	const { relatedModels } = await open({ ebiosrm: true });
	expect(relatedModels['operating-modes']).toMatchObject({
		count: 1,
		quotationMethod: 'standard',
		selectOptions: { likelihood: expect.arrayContaining([{ label: 'Low', value: 0 }]) }
	});
});

it('opens when the server gives no likelihoods', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	const { relatedModels } = await open({ ebiosrm: true }, 500);
	expect(relatedModels['operating-modes']).toMatchObject({
		quotationMethod: 'standard',
		selectOptions: {}
	});
	expect(log).toHaveBeenCalledOnce();
	log.mockRestore();
});

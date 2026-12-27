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

import { getModelInfo } from '#lib/utils/crud.js';
import { loadDetail } from '#lib/utils/load.js';

/** The page of a record that the server refuses. The layouts above lead to `to`, or nowhere. */
const open = (status: number, to?: string) =>
	loadDetail({
		event: {
			fetch: async () => Response.json({ detail: 'No.' }, { status }),
			parent: async () => (to ? redirect(302, to) : {}),
			cookies: { get: () => undefined },
			locals: { getFeatureFlags: async () => ({}) }
		},
		model: getModelInfo('applied-controls'),
		id: '3f0a4a1e-6d1c-4b0e-9f0e-0a4b8f6f1c11'
	} as any).catch((thrown: any) => thrown);

beforeEach(() => void setFlash.mockReset());

it('leads to the sign-in after a session has ended', async () => {
	const to = '/login?next=/applied-controls/1';
	expect(await open(401, to)).toMatchObject({ status: 302, location: to });
});

it('leads to the second factor and says nothing on the way', async () => {
	for (const status of [401, 403, 404]) {
		expect(await open(status, '/setup-mfa')).toMatchObject({ status: 302, location: '/setup-mfa' });
	}
	expect(setFlash).not.toHaveBeenCalled();
});

it('leads to the list when there is no such record', async () => {
	expect(await open(404)).toMatchObject({ status: 302, location: '/applied-controls' });
	expect(setFlash).toHaveBeenCalledOnce();
});

it('keeps the number of every other refusal', async () => {
	for (const status of [401, 403, 500, 503]) {
		const result = await open(status);
		expect(result.status).toBe(status);
		expect(result.location).toBeUndefined();
	}
	expect(setFlash).not.toHaveBeenCalled();
});

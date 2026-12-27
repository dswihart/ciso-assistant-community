import { redirect } from '@sveltejs/kit';
import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { page, setFlash } = vi.hoisted(() => ({
	page: { data: { featureflags: undefined as Record<string, boolean> | undefined } },
	setFlash: vi.fn()
}));
vi.mock('$app/state', () => ({ page }));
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

import Experimental from '../../../routes/(app)/(internal)/experimental/+page.svelte';
import { load } from '../../../routes/(app)/(internal)/experimental/questionnaire-autopilot/+layout.server.js';

const AUTOPILOT = '/experimental/questionnaire-autopilot';
const links = () => screen.getAllByRole('link').map((link) => link.getAttribute('href'));

const open = async (flags?: Record<string, boolean>, parent = async () => ({})) =>
	load({ cookies: {}, locals: { getFeatureFlags: async () => flags }, parent } as any);

beforeEach(() => void setFlash.mockReset());
afterEach(cleanup);

// The server leaves the name out when it has no assistant at all.
const off: [string, Record<string, boolean> | undefined][] = [
	['switched off', { experimental: true, chat_mode: false }],
	['not on this server', { experimental: true }],
	['unknown', undefined]
];

it.each(off)('offers no questionnaire autopilot when the assistant is %s', (_, flags) => {
	page.data.featureflags = flags;
	render(Experimental);
	expect(links()).not.toContain(AUTOPILOT);
	expect(links()).toContain('/experimental/data-import');
});

it('offers it when the assistant is on', () => {
	page.data.featureflags = { experimental: true, chat_mode: true };
	render(Experimental);
	expect(links()).toContain(AUTOPILOT);
});

it.each(off)('leads back from its page when the assistant is %s', async (_, flags) => {
	await expect(open(flags)).rejects.toMatchObject({ status: 302, location: '/experimental' });
	expect(setFlash).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ type: 'warning', message: 'forkAssistantOff' }),
		expect.anything()
	);
});

it('says nothing on the way to the sign-in', async () => {
	const signIn = open(undefined, async () => redirect(302, '/login'));
	await expect(signIn).rejects.toMatchObject({ status: 302, location: '/login' });
	expect(setFlash).not.toHaveBeenCalled();
});

it('opens its page when the assistant is on', async () => {
	expect(await open({ chat_mode: true })).toBeUndefined();
	expect(setFlash).not.toHaveBeenCalled();
});

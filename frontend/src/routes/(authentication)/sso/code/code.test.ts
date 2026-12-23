import { expect, it, vi } from 'vitest';
import { redirect } from '@sveltejs/kit';
import { m } from '#paraglide/messages.js';
import { actions, load } from './+page.server';

const waiting = {
	status: 401,
	data: { flows: [{ id: 'mfa_authenticate', is_pending: true, types: ['totp'] }] }
};
const done = { status: 200, meta: { access_token: 'a', session_token: 'b' } };

type Reply = { status: number; errors?: { code: string }[] } | 'ended';

function event(
	reply: Reply,
	entry: Record<string, string> = {},
	next = '/risk-assessments?page=2'
) {
	const body = new FormData();
	for (const [key, value] of Object.entries(entry)) body.set(key, value);
	const url = `https://ciso.example.test/sso/code?next=${encodeURIComponent(next)}`;
	return {
		url: new URL(url),
		request: new Request(url, { method: 'POST', body }),
		setHeaders: vi.fn(),
		cookies: { get: () => 'waits', set: vi.fn(), delete: vi.fn() },
		fetch: vi.fn(async () => {
			if (reply === 'ended') redirect(302, '/login?next=/sso/code');
			return Response.json(reply, { status: reply.status });
		})
	};
}
const open = (e: ReturnType<typeof event>) => load(e as unknown as Parameters<typeof load>[0]);
const send = (e: ReturnType<typeof event>, action: 'code' | 'key' = 'code') =>
	actions[action](e as unknown as Parameters<(typeof actions)['code']>[0]);
const TOO_LATE = { location: '/login?error=forkSsoTooLate' };

it('shows what the person can use', async () => {
	await expect(open(event(waiting))).resolves.toMatchObject({ kinds: ['totp'] });
});

it('starts again when nothing waits for a code', async () => {
	await expect(open(event({ status: 401 }))).rejects.toMatchObject(TOO_LATE);
	await expect(open(event('ended'))).rejects.toMatchObject(TOO_LATE);
});

it('gives the token after the right code and opens the page that was asked for', async () => {
	const e = event(done, { code: '123 456' });
	await expect(send(e)).rejects.toMatchObject({ location: '/risk-assessments?page=2' });
	expect(e.fetch).toHaveBeenCalledWith(
		expect.stringContaining('/auth/2fa/authenticate'),
		expect.objectContaining({ body: '{"code":"123456"}' })
	);
	expect(e.cookies.set.mock.calls.map(([name, value]) => [name, value])).toEqual([
		['token', 'a'],
		['allauth_session_token', 'b']
	]);
	expect(e.cookies.delete).toHaveBeenCalledWith('sessionid', { path: '/' });
});

it('stays in the app', async () => {
	for (const next of ['https://other.test/', '//other.test/', '/\\other.test'])
		await expect(send(event(done, { code: '1' }, next))).rejects.toMatchObject({ location: '/' });
});

it('gives nothing after a wrong code', async () => {
	const e = event({ status: 400 }, { code: '000000' });
	await expect(send(e)).resolves.toMatchObject({ status: 400 });
	expect(e.cookies.set).not.toHaveBeenCalled();
	await expect(send(event({ status: 429 }, { code: '0' }))).resolves.toMatchObject({ status: 429 });
	await expect(send(event({ status: 409 }, { code: '0' }))).rejects.toMatchObject(TOO_LATE);
});

it('says that there were too many wrong codes, and not that the code is wrong', async () => {
	const errors = [{ code: 'too_many_login_attempts' }];
	const problem = m.tooManyAttempts();
	await expect(send(event({ status: 400, errors }, { code: '123456' }))).resolves.toMatchObject({
		status: 429,
		data: { problem }
	});
	const wrong = event({ status: 400, errors: [{ code: 'incorrect_code' }] }, { code: '1' });
	await expect(send(wrong)).resolves.toMatchObject({ data: { problem: m.forkMfaCodeWrong() } });
});

it('does not call the code wrong when the backend gives no answer', async () => {
	await expect(send(event({ status: 503 }, { code: '123456' }))).resolves.toMatchObject({
		status: 502,
		data: { problem: m.forkCodeNoAnswer() }
	});
});

it('takes a security key, and no nonsense', async () => {
	const e = event(done, { credential: '{"id":"x"}' });
	await expect(send(e, 'key')).rejects.toMatchObject({ location: '/risk-assessments?page=2' });
	const bad = event(done, { credential: 'nonsense' });
	await expect(send(bad, 'key')).resolves.toMatchObject({ status: 400 });
	expect(bad.fetch).not.toHaveBeenCalled();
});

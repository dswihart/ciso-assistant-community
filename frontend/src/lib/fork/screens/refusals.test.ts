import { beforeEach, describe, expect, it, vi } from 'vitest';

const flash = vi.hoisted(() => vi.fn());
vi.mock('sveltekit-flash-message/server', () => ({ setFlash: flash }));

const { defaultDeleteFormAction } = await import('#lib/utils/actions.js');
const { sayWhenShut } = await import('./shutExport');

const ID = '3f0c2c1e-0000-4000-8000-000000000001';
const REASON = 'This change would delete solution "A", which another domain uses. (guard.x)';
const answers = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

beforeEach(() => flash.mockClear());

describe('a delete that the server refuses', () => {
	function remove(status: number, body: unknown) {
		const data = new FormData();
		data.set('id', ID);
		const event = {
			request: { formData: async () => data },
			fetch: async () => answers(status, body)
		};
		return defaultDeleteFormAction({ event: event as never, urlModel: 'folders' });
	}

	it('tells the reason on the screen', async () => {
		await remove(400, { non_field_errors: [REASON] });
		expect(flash).toHaveBeenCalledOnce();
		expect(flash.mock.calls[0][0]).toMatchObject({ type: 'error', message: REASON });
	});

	it('gives all reasons when there is more than one', async () => {
		await remove(400, { non_field_errors: [REASON, 'Another reason.'] });
		expect(flash.mock.calls[0][0].message).toBe(`${REASON} Another reason.`);
	});

	it('tells a record that is gone', async () => {
		await remove(404, { detail: 'Not found.' });
		expect(flash.mock.calls[0][0].message).toBe('Not found.');
	});

	it('says that it failed when the server gives no reason', async () => {
		await remove(400, {});
		expect(flash).toHaveBeenCalledOnce();
		expect(flash.mock.calls[0][0].type).toBe('error');
	});

	it('still tells an error only once', async () => {
		await remove(400, { error: 'some reason' });
		expect(flash).toHaveBeenCalledOnce();
	});
});

describe('an export that is shut', () => {
	const cookies = {} as never;

	it('leads back to the record and says why', async () => {
		const answer = answers(404, { error: 'guard.shut' });
		await expect(sayWhenShut(answer, cookies, `/processings/${ID}`)).rejects.toMatchObject({
			status: 303,
			location: `/processings/${ID}`
		});
		expect(flash.mock.calls[0][0].type).toBe('error');
	});

	it('leaves every other answer alone', async () => {
		for (const [status, body] of [
			[200, { error: 'guard.shut' }],
			[404, { detail: 'Not found.' }],
			[500, {}]
		] as const)
			await sayWhenShut(answers(status, body), cookies, '/');
		await sayWhenShut(new Response('<html>', { status: 404 }), cookies, '/');
		expect(flash).not.toHaveBeenCalled();
	});
});

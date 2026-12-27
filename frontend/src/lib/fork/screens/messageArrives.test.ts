import { expect, it } from 'vitest';
import { loadFlash } from 'sveltekit-flash-message/server';
import { load } from '../../../routes/(app)/(internal)/+layout.server.js';

const message = { type: 'warning', message: 'Object not found.' };

/** A page that a browser opens. The two layouts share its cookies, and the inner one has the last word. */
async function open() {
	const jar = new Map([['flash', JSON.stringify(message)]]);
	const event: any = {
		cookies: { get: (name: string) => jar.get(name), delete: (name: string) => jar.delete(name) },
		request: { headers: new Headers({ 'sec-fetch-dest': 'document', accept: 'text/html' }) },
		route: { id: '/(app)/(internal)/assets' },
		untrack: (read: () => unknown) => read(),
		locals: { getUser: async () => ({ id: 'user' }) }
	};
	const outer = await loadFlash(async () => ({ settings: {} }))(event);
	return { ...outer, ...((await load(event)) as object) };
}

it('keeps a message for a page that was opened directly', async () => {
	expect(await open()).toEqual({ flash: message, settings: {}, user: { id: 'user' } });
});

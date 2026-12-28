import { beforeEach, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { THIRD_PARTY_URL_MODEL, URL_MODEL } from '#lib/utils/types.js';
import { fileOf, pageOfFile } from './fileAddress';
import { signInForFile } from './signInForFile';

const id = '3f0a4a1e-6d1c-4b0e-9f0e-0a4b8f6f1c11';
const address = `https://localhost/evidences/${id}/attachment?v=2&w=3`;
const window = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' };

let session: number | undefined;
let asked: number;
beforeEach(() => {
	session = 401;
	asked = 0;
});

/** Asks for the address of a file, and the server has answered with this number. */
async function ask(
	status: number,
	headers: Record<string, string>,
	{ token = 'old' as string | undefined, method = 'GET', route = '/(app)/(third-party)/x' } = {}
) {
	const answer = await signInForFile({
		event: {
			request: new Request(address, { method, headers }),
			url: new URL(address),
			route: { id: route },
			cookies: { get: (name: string) => (name === 'token' ? token : undefined) },
			fetch: async () => {
				asked++;
				if (!session) throw new TypeError('fetch failed');
				return new Response('{}', { status: session });
			}
		},
		resolve: async () => new Response('answer', { status })
	} as never);
	return [answer.status, answer.headers.get('location')];
}
const file = `/evidences/${id}/attachment?v=2&w=3`;
const home = `/evidences/${id}?v=2&w=3#file=${encodeURIComponent(file)}`;
const signIn = [302, `/login?next=${encodeURIComponent(home)}`];

it('leads somebody who opens a file to the sign-in, and then to the page of the file', async () => {
	expect(await ask(401, window)).toEqual(signIn);
	// Most files say 400 for every refusal.
	expect(await ask(400, window)).toEqual(signIn);
	expect(await ask(401, window, { token: undefined })).toEqual(signIn);
});

it('opens the file from its own page, and no other address', () => {
	const from = (hash: string, path = `/evidences/${id}`) =>
		fileOf(new URL(`https://localhost${path}#file=${hash}`));
	expect(fileOf(new URL(home, address))).toBe('https://localhost' + file);
	expect(from(encodeURIComponent('/assets/export?a=1'), '/assets')).toBe(
		'https://localhost/assets/export?a=1'
	);
	expect(from(encodeURIComponent('/.//elsewhere.example/export'), '//elsewhere.example')).toBe(
		'https://localhost//elsewhere.example/export'
	);
	for (const other of [
		'https://elsewhere.example' + file,
		'//elsewhere.example' + file,
		'\\\\elsewhere.example' + file,
		'https://localhost:8000' + file,
		'javascript:void(0)',
		'data:text/html,x',
		'/logout',
		'/assets/export',
		`/evidences/${id}`,
		`/evidences/${id}/../../logout`,
		''
	])
		expect(from(encodeURIComponent(other)), other).toBeUndefined();
	expect(from('%E0%A4%A')).toBeUndefined();
	expect(fileOf(new URL(`https://localhost/evidences/${id}#other`))).toBeUndefined();
});

it('leaves the number to a program and to a call of a page', async () => {
	for (const headers of [
		{},
		{ accept: '*/*' },
		{ accept: 'application/json' },
		{ 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty', accept: 'text/html' },
		// A link that only saves a file, in Safari and in the other browsers.
		{ accept: 'text/html,*/*;q=0.8' },
		{ 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'empty', accept: 'text/html' }
	] as Record<string, string>[])
		expect(await ask(401, headers)).toEqual([401, null]);
	expect(await ask(401, window, { method: 'POST' })).toEqual([401, null]);
	expect(asked).toBe(0);
});

it('leaves a refusal alone while the session lasts, and when nobody knows', async () => {
	for (const status of [200, 503, undefined]) {
		session = status;
		expect(await ask(400, window)).toEqual([400, null]);
	}
});

it('does nothing for a file that comes, and outside of the app', async () => {
	expect(await ask(200, window)).toEqual([200, null]);
	expect(await ask(404, window, { token: undefined, route: '/trust/[slug]' })).toEqual([404, null]);
	expect(asked).toBe(0);
});

it('knows a page for every file that the browser saves', () => {
	const routes = readdirSync('src/routes/(app)', { recursive: true })
		.map((path) => String(path).replaceAll('\\', '/'))
		.filter((path) => /\+(page\.svelte|server\.ts)$/.test(path));
	const inWords = (path: string) => '/' + path.replace(/\([^/]*\)\//g, '').replace(/\/?\+.*$/, '');
	const pages = routes.filter((path) => path.endsWith('+page.svelte')).map(inWords);
	const models = [...URL_MODEL, ...THIRD_PARTY_URL_MODEL] as string[];
	const isPage = (path: string) => {
		const shape = path.replace(id, '[id=uuid]');
		const [, model, ...rest] = shape.split('/');
		return (
			pages.includes(shape) ||
			(models.includes(model) && pages.includes(['', '[model=urlmodel]', ...rest].join('/')))
		);
	};
	const files = routes
		.filter((path) => path.endsWith('+server.ts'))
		.filter((path) => {
			const text = readFileSync(`src/routes/(app)/${path}`, 'utf8');
			return /const GET\b/.test(text) && /content-disposition/i.test(text);
		})
		.map(inWords);
	expect(files.length).toBeGreaterThan(30);
	const lost = files
		.map((path) => path.replace('[model=urlmodel]', 'assets').replace(/\[[^\]]+\]/g, id))
		.filter((path) => !isPage(pageOfFile(path)));
	expect(lost).toEqual([]);
});

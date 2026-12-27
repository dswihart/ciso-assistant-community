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

import { GET as choices } from '../../../routes/(app)/(internal)/[model=urlmodel]/[id=uuid]/[field=fields]/+server.js';
import { GET as zip } from '../../../routes/(app)/(internal)/compliance-assessments/[id=uuid]/export/+server.js';
import { GET as forRequirement } from '../../../routes/(app)/(internal)/requirement-assessments/[id=uuid]/suggestions/applied-controls/+server.js';
import { GET as forAudit } from '../../../routes/(app)/(third-party)/compliance-assessments/[id=uuid]/suggestions/applied-controls/+server.js';
import { GET as revisionFile } from '../../../routes/(app)/(third-party)/evidence-revisions/[id=uuid]/attachment/+server.js';
import { GET as evidenceFile } from '../../../routes/(app)/(third-party)/evidences/[id=uuid]/attachment/+server.js';

const id = '3f0a4a1e-6d1c-4b0e-9f0e-0a4b8f6f1c11';
const webPage = (status: number) => new Response('<!doctype html>', { status });
const json = (status: number) => Response.json({ detail: 'No.' }, { status });
const empty = (status: number) => new Response(null, { status });
const bytes = new Uint8Array([80, 75, 3, 4, 0, 255, 128, 10]);
const file = () =>
	new Response(bytes, {
		headers: { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="a.png"' }
	});

/** The address, and what the server says when there is no such record: about the part, and about it. */
const all: [string, any, () => Response][] = [
	['ZIP of an audit', zip, () => json(404)],
	['file of an evidence', evidenceFile, () => empty(403)],
	['file of an evidence revision', revisionFile, () => empty(403)],
	['controls for an audit', forAudit, () => webPage(500)],
	['controls for a requirement', forRequirement, () => webPage(500)],
	['choices of a policy', choices, () => webPage(404)]
];

async function ask(handler: any, part: () => Response, record: () => Response) {
	const asked: Response[] = [];
	const setHeaders = vi.fn();
	const answer = await Promise.resolve(
		handler({
			params: { id, model: 'policies', field: 'status' },
			url: new URL('https://localhost/'),
			cookies: {},
			setHeaders,
			fetch: async (address: string) => {
				const response = new RegExp(`/${id}/$`).test(String(address)) ? record() : part();
				asked.push(response);
				return response;
			}
		})
	).catch((thrown: any) => thrown);
	return { answer, asked, setHeaders };
}

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));

it.each(all)('%s: 404 when there is no such record', async (_, handler, part) => {
	expect((await ask(handler, part, () => json(404))).answer.status).toBe(404);
});

it.each(all)('%s: the same for a record that is hidden', async (_, handler, part) => {
	const gone = await ask(handler, part, () => json(404));
	const hidden = await ask(handler, handler === choices ? part : () => empty(403), () => json(404));
	expect(hidden.answer.status).toBe(gone.answer.status);
	expect(hidden.answer.body).toEqual(gone.answer.body);
});

it.each(all)('%s: other refusals keep their number', async (_, handler) => {
	for (const status of [401, 403, 500]) {
		// The ZIP asks for the record first, the others for the part.
		const record = handler === zip ? () => json(status) : () => Response.json({ id });
		for (const part of [json, empty, webPage]) {
			const { answer } = await ask(handler, () => part(status), record);
			expect(answer.status).toBe(status);
		}
	}
});

it.each(all)('%s: a failure is no missing record', async (_, handler) => {
	const { answer } = await ask(
		handler,
		() => webPage(500),
		() => webPage(500)
	);
	expect(answer.status).toBe(500);
});

it('a file is handed on as it is', async () => {
	for (const handler of [evidenceFile, revisionFile]) {
		const { answer, asked, setHeaders } = await ask(handler, file, () => json(404));
		expect(new Uint8Array(await answer.arrayBuffer())).toEqual(bytes);
		expect(answer.status).toBe(200);
		expect(asked).toHaveLength(1);
		expect(setHeaders).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ 'Content-Type': 'image/png' })
		);
	}
});

it('leaves no refusal unread, which would end the process', async () => {
	for (const handler of [zip, evidenceFile, revisionFile, forAudit, forRequirement]) {
		const part = handler === zip ? () => json(404) : () => webPage(500);
		const { asked } = await ask(handler, part, () => webPage(404));
		for (const answer of asked) await expect(answer.text()).rejects.toThrow();
	}
});

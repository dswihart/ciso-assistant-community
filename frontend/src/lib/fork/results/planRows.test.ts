import { describe, expect, it, vi } from 'vitest';
import { planRows } from './planRows';

const PLAN = 'http://backend/api/compliance-assessments/a1/action-plan/';
const LIST = 'http://backend/api/applied-controls/';

/** A server that knows these controls, gives them in parts, and cannot sort by cost. */
function server(costs: Record<string, string>, withCost = true) {
	const ids = Object.keys(costs);
	return vi.fn(async (address: unknown) => {
		const { pathname, searchParams: q } = new URL(String(address));
		const from = Number(q.get('offset') ?? 0);
		const to = from + Number(q.get('limit') ?? 5000);
		const full = withCost || pathname.endsWith('/full/');
		return Response.json({
			count: ids.length,
			next: to < ids.length ? 'more' : null,
			previous: null,
			results: ids
				.slice(from, to)
				.map((id) => ({ id, name: `n-${id}`, ...(full ? { annual_cost: costs[id] } : {}) }))
		});
	}) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}
const ids = async (res: Response) =>
	(await res.json()).results.map(({ id }: { id: string }) => id).join('');
const costs = { a: '100.00', b: '0.00', c: '9.50', d: '1000.00', e: '0.00', f: '9.50' };

describe('the rows of an action plan', () => {
	it('sorts by the amount, not by its text, with no cost at the end in both directions', async () => {
		expect(await ids(await planRows(server(costs), `${PLAN}?ordering=annual_cost`))).toBe('cfadbe');
		expect(await ids(await planRows(server(costs), `${PLAN}?ordering=-annual_cost`))).toBe(
			'dacfbe'
		);
	});

	it('sorts the whole plan and answers with the page that was asked for', async () => {
		const many = Object.fromEntries(
			Array.from({ length: 450 }, (_, i) => [`c${i}`, `${((i * 7) % 450) + 1}.00`])
		);
		const fetch = server(many);
		const res = await planRows(
			fetch,
			`${PLAN}?offset=10&limit=5&search=x&status=active&status=to_do&ordering=-annual_cost`
		);
		const answer = await res.json();
		expect(answer.count).toBe(450);
		expect(answer.results.map((row: any) => row.annual_cost)).toEqual(
			[440, 439, 438, 437, 436].map((n) => `${n}.00`)
		);
		expect(fetch).toHaveBeenCalledTimes(3);
		for (const [address] of fetch.mock.calls) {
			const query = new URL(address).searchParams;
			expect(query.get('search')).toBe('x');
			expect(query.getAll('status')).toEqual(['active', 'to_do']);
			expect(query.has('ordering')).toBe(false);
		}
	});

	it('reads only the costs and then this page, when a quick address knows the costs', async () => {
		const plan = server(costs);
		const asked: URL[] = [];
		const fetch = (async (address: string) => {
			const url = new URL(address);
			asked.push(url);
			const wanted = url.searchParams.get('id')?.split(',');
			const answer = await (await plan(address)).json();
			if (wanted) {
				answer.results = Object.keys(costs)
					.filter((id) => wanted.includes(id))
					.map((id) => ({ id, name: `n-${id}` }));
			}
			return Response.json(answer);
		}) as unknown as typeof globalThis.fetch;
		const quick = `${LIST}full/?compliance_assessments=a1&link_type=all`;
		const res = await planRows(
			fetch,
			`${PLAN}?offset=2&limit=3&search=x&link_type=existing&ordering=-annual_cost`,
			{ quick }
		);
		const answer = await res.json();
		expect(answer.count).toBe(6);
		expect(answer.results.map((row: any) => [row.id, row.name, row.annual_cost])).toEqual([
			['c', 'n-c', '9.50'],
			['f', 'n-f', '9.50'],
			['b', 'n-b', '0.00']
		]);
		expect(asked).toHaveLength(3);
		expect(Object.fromEntries(asked[0].searchParams)).toEqual({
			compliance_assessments: 'a1',
			link_type: 'existing',
			search: 'x',
			fields: 'id,annual_cost,cost',
			limit: '5000'
		});
		expect(asked[2].searchParams.get('id')).toBe('c,f,b');
	});

	it.each(['fails', 'knows fewer controls'])('reads the whole plan when it %s', async (how) => {
		const plan = server(costs);
		const { a, ...fewer } = costs;
		const other = how === 'fails' ? async () => new Response('', { status: 500 }) : server(fewer);
		const fetch = vi.fn((address: any) =>
			String(address).includes('/full/') ? (other as any)(address) : plan(address)
		);
		const res = await planRows(fetch as any, `${PLAN}?ordering=annual_cost`, {
			quick: `${LIST}full/?compliance_assessments=a1`
		});
		expect(await ids(res)).toBe('cfadbe');
	});

	it('leaves every other order to the server', async () => {
		const fetch = server(costs);
		await planRows(fetch, `${PLAN}?offset=0&limit=5&ordering=-eta`);
		expect(fetch.mock.calls).toEqual([[`${PLAN}?offset=0&limit=5&ordering=-eta`]]);
	});

	it('adds the cost to a list that comes without it, with the same query', async () => {
		const fetch = server(costs, false);
		const res = await planRows(fetch, `${LIST}?limit=2&ordering=-eta&id=a,b`, {
			missing: `${LIST}full/`
		});
		expect((await res.json()).results).toEqual([
			{ id: 'a', name: 'n-a', annual_cost: '100.00' },
			{ id: 'b', name: 'n-b', annual_cost: '0.00' }
		]);
		const asked = new URL(fetch.mock.calls[1][0]);
		expect(asked.pathname).toBe('/api/applied-controls/full/');
		expect(Object.fromEntries(asked.searchParams)).toEqual({
			limit: '2',
			ordering: '-eta',
			id: 'a,b',
			fields: 'id,annual_cost'
		});
		expect(
			await ids(
				await planRows(server(costs, false), `${LIST}?ordering=annual_cost`, {
					missing: `${LIST}full/`
				})
			)
		).toBe('cfadbe');
	});

	it.each(['-eta', 'annual_cost'])('hands a refusal on, in the order %s', async (order) => {
		const refuse = vi.fn(async () => Response.json({ detail: 'no' }, { status: 403 }));
		expect((await planRows(refuse as any, `${PLAN}?ordering=${order}`)).status).toBe(403);
		const res = await planRows(refuse as any, `${LIST}?ordering=${order}`, {
			missing: `${LIST}full/`
		});
		expect(res.status).toBe(403);
	});

	it.each(['-eta', 'annual_cost'])(
		'keeps the controls without the costs, in the order %s',
		async (order) => {
			const list = server(costs, false);
			const noCosts = vi.fn(async (address: unknown) =>
				String(address).includes('/full/')
					? new Response('<h1>Server Error</h1>', { status: 500 })
					: list(address as string)
			);
			const res = await planRows(noCosts as any, `${LIST}?ordering=${order}`, {
				missing: `${LIST}full/`
			});
			expect(res.status).toBe(200);
			const { count, results } = await res.json();
			expect(count).toBe(6);
			expect(results).toHaveLength(6);
			expect(results.every((row: any) => row.annual_cost === undefined)).toBe(true);
		}
	);
});

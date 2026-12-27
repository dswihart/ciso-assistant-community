import { expect, it, vi } from 'vitest';

vi.mock('#lib/utils/constants.js', () => ({ BASE_API_URL: 'http://backend/api' }));
const { controlRows, leftOut, planOfAnalysis } = await import('./actionPlan');

const answers = (byPart: Record<string, unknown>) =>
	vi.fn(async (address: unknown) => {
		const part = Object.keys(byPart).find((key) => String(address).includes(key));
		return part ? Response.json(byPart[part]) : new Response('<html>', { status: 404 });
	}) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

it('names each control of the analysis once, and leaves out a hidden one', async () => {
	const fetch = answers({
		'business-impact-analysis/b1/': { id: 'b1', name: 'Plan' },
		'asset-assessments/?bia=b1': {
			results: [
				{ associated_controls: [{ id: 'c2' }, { id: 'c1' }] },
				{ associated_controls: [{ id: 'c1' }, {}] },
				{}
			]
		}
	});
	const plan = await planOfAnalysis(fetch, 'b1');
	expect(plan.controls).toEqual(['c1', 'c2']);
	expect(plan.record.name).toBe('Plan');
});

it('answers 404 for an analysis that is not there', async () => {
	const fetch = answers({});
	await expect(planOfAnalysis(fetch, 'b1')).rejects.toMatchObject({ status: 404 });
	expect(fetch).toHaveBeenCalledTimes(1);
});

it('never asks for all controls when none is linked', async () => {
	const fetch = answers({});
	const answer = await controlRows(fetch, [], new URLSearchParams('limit=10'));
	expect(await answer.json()).toMatchObject({ count: 0, results: [] });
	expect(fetch).not.toHaveBeenCalled();
});

it('asks for the linked controls only, whatever the address of the page says', async () => {
	const fetch = answers({ 'applied-controls/': { count: 2, results: [] } });
	await controlRows(fetch, ['c1', 'c2'], new URLSearchParams('limit=10&id=other'));
	expect(fetch).toHaveBeenCalledWith('http://backend/api/applied-controls/?limit=10&id=c1%2Cc2');
});

it('shows the yearly cost, which the list of controls leaves out', async () => {
	const fetch = answers({
		'applied-controls/full/': { count: 1, results: [{ id: 'c1', annual_cost: '1234.50' }] },
		'applied-controls/?': { count: 1, results: [{ id: 'c1', name: 'Backup' }] }
	});
	const answer = await controlRows(fetch, ['c1'], new URLSearchParams('limit=10'));
	expect((await answer.json()).results).toEqual([
		{ id: 'c1', name: 'Backup', annual_cost: '1234.50' }
	]);
});

it('keeps the address short enough for the backend, and says how many are missing', async () => {
	const many = Array.from({ length: 200 }, () => crypto.randomUUID());
	const fetch = answers({ 'applied-controls/': { count: 90, results: [] } });
	await controlRows(fetch, many, new URLSearchParams());
	for (const [address] of fetch.mock.calls) expect(String(address).length).toBeLessThan(3800);
	expect(leftOut(many)).toBe(110);
	expect(leftOut(many.slice(0, 90))).toBe(0);
});

import { expect, it, vi } from 'vitest';

vi.mock('#lib/utils/constants.js', () => ({ BASE_API_URL: 'http://backend/api' }));
const { withOwnMatrix } = await import('./reportMatrix');

const matrix = (id: string, size: number) => ({
	id,
	json_definition: JSON.stringify({ probability: Array(size).fill({}) })
});
const part = (...own: ({ id?: string } | null)[]) => ({
	risk_assessment: { name: 'Assessment' },
	risk_matrix: matrix('study', 4),
	risk_scenarios: own.map((risk_matrix) => ({ risk_matrix }))
});
const answer = (res: Response) =>
	vi.fn(async () => res) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

it('takes the matrix on which the scenarios are rated', async () => {
	const fetch = answer(Response.json(matrix('own', 5)));
	const before = part({}, { id: 'own' });
	const after = await withOwnMatrix(fetch, before);
	expect(after).toEqual({ ...before, risk_matrix: matrix('own', 5) });
	expect(fetch.mock.calls).toEqual([['http://backend/api/risk-matrices/own/']]);
});

it.each([
	['the same matrix', part({ id: 'study' })],
	['no scenario', part()],
	['a matrix that is hidden', part({}, null)],
	['no risk assessment', null]
])('asks for nothing with %s', async (_, before) => {
	const fetch = answer(new Response());
	expect(await withOwnMatrix(fetch, before)).toBe(before);
	expect(fetch).not.toHaveBeenCalled();
});

it('shows no matrix rather than the wrong one', async () => {
	const fetch = answer(new Response('', { status: 404 }));
	const { risk_matrix } = await withOwnMatrix(fetch, part({ id: 'own' }));
	expect(JSON.parse(risk_matrix.json_definition)).toMatchObject({ grid: [], probability: [] });
});

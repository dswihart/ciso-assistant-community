import { BASE_API_URL } from '#lib/utils/constants.js';

const EMPTY = JSON.stringify({ probability: [], impact: [], risk: [], grid: [] });

type MatrixPart = {
	risk_matrix: { id: string; json_definition: string };
	risk_scenarios: { risk_matrix?: { id?: string } | null }[];
};

/**
 * The backend sends the matrix of the study with the scenarios of its risk assessment. The two can
 * have different matrices: each form can change its own. The scenarios are rated on that of the
 * assessment, so the report needs that one. When it cannot be read, the page shows none, because
 * the numbers mean something else on another matrix. For a user who may not see any matrix the
 * backend hides which one it is: then that of the study stays.
 */
export async function withOwnMatrix<T extends MatrixPart | null | undefined>(
	fetcher: typeof fetch,
	part: T
): Promise<T> {
	const own = part?.risk_scenarios.find((scenario) => scenario.risk_matrix?.id)?.risk_matrix?.id;
	if (!part || !own || own === part.risk_matrix.id) return part;
	const res = await fetcher(`${BASE_API_URL}/risk-matrices/${own}/`);
	const risk_matrix = res.ok ? await res.json() : { id: own, json_definition: EMPTY };
	return { ...part, risk_matrix };
}

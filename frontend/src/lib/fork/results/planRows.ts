import { json } from '@sveltejs/kit';
import { inOrder, type Row } from './costOrder.js';

type Answer = { count: number; next: string | null; results: Row[] };
type Fetch = typeof globalThis.fetch;

export interface Costs {
	/** The address that knows the cost, for a list that comes without it. */
	missing?: string;
	/** An address that gives the costs of the same plan in one small answer. */
	quick?: string;
	/** The settings know the currency of a control that names none. */
	settings?: () => Promise<{ currency?: string } | undefined>;
}

/** Controls read at a time while a plan is put in order. */
const PART = 200;
/** The most that the server gives in one answer. */
const ALL = 5000;
/** The backend takes about 4000 characters in one address, and an id has 36. */
export const IDS = 90;

/** The same address with other values of its query. An empty value takes one out. */
function changed(address: string, values: Record<string, string>): string {
	const url = new URL(address);
	for (const [key, value] of Object.entries(values)) {
		if (value) url.searchParams.set(key, value);
		else url.searchParams.delete(key);
	}
	return url.href;
}

/** An address with the query of another one added. Its own values stay where the other has none. */
function withQuery(address: string, other: string): string {
	const url = new URL(address);
	const query = new URL(other).searchParams;
	for (const key of new Set(query.keys())) {
		url.searchParams.delete(key);
		for (const value of query.getAll(key)) url.searchParams.append(key, value);
	}
	return url.href;
}

/** A part of the plan, with the costs. */
async function read(fetch: Fetch, at: string, missing?: string): Promise<Response> {
	if (!missing) return fetch(at);
	const costs = changed(withQuery(missing, at), { fields: 'id,annual_cost' });
	const [rows, amounts] = await Promise.all([fetch(at), fetch(costs)]);
	if (!rows.ok || !amounts.ok) return rows;
	const answer: Answer = await rows.json();
	const byId = new Map(
		((await amounts.json()) as Answer).results.map((row) => [row.id, row.annual_cost])
	);
	const results = answer.results.map((row) => ({ ...row, annual_cost: byId.get(row.id) }));
	return json({ ...answer, results });
}

/**
 * The page that was asked for, without reading the whole plan: first only the costs, then the
 * controls of this page. Nothing when the two do not fit together.
 */
async function quickly(
	fetch: Fetch,
	address: string,
	order: (rows: Row[]) => Row[],
	{ missing, quick = missing }: Costs
) {
	if (!quick) return;
	const plain = changed(address, { ordering: '', offset: '', limit: '' });
	const [amounts, one] = await Promise.all([
		fetch(changed(withQuery(quick, plain), { fields: 'id,annual_cost,cost', limit: `${ALL}` })),
		fetch(changed(plain, { limit: '1' }))
	]);
	if (!amounts.ok || !one.ok) return;
	const known: Answer = await amounts.json();
	const { count }: Answer = await one.json();
	if (known.next || known.count !== count) return;

	const query = new URL(address).searchParams;
	const from = Number(query.get('offset')) || 0;
	const ordered = order(known.results);
	const shown = ordered.slice(from, from + (Number(query.get('limit')) || ordered.length));
	const parts = Array.from({ length: Math.ceil(shown.length / IDS) }, (_, i) =>
		shown.slice(i * IDS, (i + 1) * IDS).map(({ id }) => id)
	);
	const answers = await Promise.all(
		parts.map((ids) => fetch(changed(plain, { id: ids.join(','), limit: `${ids.length}` })))
	);
	if (answers.some((res) => !res.ok)) return;
	const rows = new Map<string, Row>();
	for (const res of answers) {
		for (const row of ((await res.json()) as Answer).results) rows.set(row.id, row);
	}
	if (shown.some(({ id }) => !rows.has(id))) return;
	const results = shown.map(({ id, annual_cost, cost_currencies }) => ({
		...rows.get(id),
		annual_cost,
		cost_currencies
	}));
	return json({ count, next: null, previous: null, results });
}

/** The same page from the whole plan. */
async function slowly(
	fetch: Fetch,
	address: string,
	order: (rows: Row[]) => Row[],
	{ missing }: Costs
) {
	const all: Row[] = [];
	let answer: Answer;
	do {
		const part = { ordering: '', limit: `${PART}`, offset: `${all.length}` };
		const res = await read(fetch, changed(address, part), missing);
		if (!res.ok) return res;
		answer = await res.json();
		all.push(...answer.results);
	} while (answer.next && answer.results.length);

	const query = new URL(address).searchParams;
	const from = Number(query.get('offset')) || 0;
	const results = order(all).slice(from, from + (Number(query.get('limit')) || all.length));
	return json({ ...answer, next: null, previous: null, results });
}

/**
 * The rows of an action plan, with the yearly cost of each control.
 *
 * One cost that the server cannot write makes a whole answer about costs an error. Then a list that
 * comes without the cost still shows its controls, as before, and the cell says so.
 *
 * The server works the cost out from the parts of a control and has no column to sort by: it ignores
 * this order without a word. So the plan is sorted here.
 */
export async function planRows(
	fetch: Fetch,
	address: string,
	costs: Costs = {}
): Promise<Response> {
	const order = new URL(address).searchParams.get('ordering');
	if (order !== 'annual_cost' && order !== '-annual_cost')
		return read(fetch, address, costs.missing);
	const currency = (await costs.settings?.())?.currency;
	const sorted = (rows: Row[]) => inOrder(rows, order === 'annual_cost', currency);
	return (await quickly(fetch, address, sorted, costs)) ?? slowly(fetch, address, sorted, costs);
}

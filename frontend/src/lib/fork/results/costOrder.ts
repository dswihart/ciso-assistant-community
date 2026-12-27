export type Row = {
	id: string;
	annual_cost?: string | null;
	/** An old control can have a text as its cost. */
	cost?: { currency?: string } | string | null;
	/** How many currencies the plan has. Only in an order by cost. */
	cost_currencies?: number;
};

export const currencyOf = (row: Pick<Row, 'cost'>, otherwise?: string): string =>
	(typeof row.cost === 'object' && row.cost?.currency) || otherwise || '€';

/** How many currencies the costs of a plan have. Before it is sorted only these rows are known. */
export const currenciesOf = (rows: Omit<Row, 'id'>[], otherwise?: string): number =>
	rows[0]?.cost_currencies ??
	new Set(rows.filter((row) => Number(row.annual_cost)).map((row) => currencyOf(row, otherwise)))
		.size;

/**
 * By currency, then by amount: there are no exchange rates, so amounts in two currencies cannot be
 * compared. The currency of most controls comes first, in both directions. A control without a cost
 * stands at the end.
 */
export function inOrder(rows: Row[], up: boolean, currency?: string): Row[] {
	const cost = (row: Row) => Number(row.annual_cost) || 0;
	const often = new Map<string, number>();
	for (const row of rows) {
		if (cost(row))
			often.set(currencyOf(row, currency), (often.get(currencyOf(row, currency)) ?? 0) + 1);
	}
	const signs = [...often.keys()].sort((a, b) => often.get(b)! - often.get(a)! || (a < b ? -1 : 1));
	const place = (row: Row) => (cost(row) ? signs.indexOf(currencyOf(row, currency)) : signs.length);
	return rows
		.map((row) => ({ ...row, cost_currencies: signs.length }))
		.sort((a, b) => place(a) - place(b) || (up ? 1 : -1) * (cost(a) - cost(b)));
}

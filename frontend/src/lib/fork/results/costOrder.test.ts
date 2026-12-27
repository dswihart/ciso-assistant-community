import { describe, expect, it } from 'vitest';
import { currenciesOf, inOrder } from './costOrder';

const row = (id: string, annual_cost: string, currency?: string) => ({
	id,
	annual_cost,
	cost: currency ? { currency } : null
});
const rows = [
	row('a', '100.00', '€'),
	row('b', '90.00', '$'),
	row('c', '0.00', '$'),
	row('d', '1000.00', '€'),
	row('e', '5000.00', '$'),
	row('f', '9.50', '£'),
	row('g', '2.00', '€')
];
const ids = (list: { id: string }[]) => list.map(({ id }) => id).join('');

describe('the order by cost', () => {
	it('keeps the currencies apart, the one of most controls first, and no cost at the end', () => {
		expect(ids(inOrder(rows, true))).toBe('gadbefc');
		expect(ids(inOrder(rows, false))).toBe('dagebfc');
	});

	it('takes the currency of the settings when a control names none', () => {
		const mixed = [
			row('a', '5.00'),
			row('b', '7.00', '£'),
			row('c', '6.00', '$'),
			row('d', '1.00')
		];
		expect(ids(inOrder(mixed, true, '£'))).toBe('dabc');
		expect(ids(inOrder([{ ...row('a', '5.00'), cost: 'old text' }, ...mixed], false, '$'))).toBe(
			'caadb'
		);
	});

	it('says how many currencies there are, and none counts for no cost', () => {
		expect(inOrder(rows, true)[0].cost_currencies).toBe(3);
		expect(currenciesOf(inOrder(rows, true).slice(0, 1))).toBe(3);
		expect(currenciesOf(rows.slice(0, 2))).toBe(2);
		expect(currenciesOf([rows[0], rows[2]])).toBe(1);
		expect(currenciesOf([])).toBe(0);
	});
});

import { describe, expect, it } from 'vitest';
import { annualCost } from './annualCost';

const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

describe('the yearly cost of a control', () => {
	it.each([
		['1234.50', '€', '1,234.50 €', '1 234,50 €'],
		['1234567.89', '€', '1,234,567.89 €', '1 234 567,89 €'],
		['0.75', '£', '£0.75', '0,75 £'],
		['2500.00', '$', '$2,500.00', '2 500,00 $'],
		['999.00', 'CHF', 'CHF 999.00', '999,00 CHF'],
		['999.00', 'C$', 'C$ 999.00', '999,00 C$'],
		['80.00', 'SEK', '80.00 SEK', '80,00 SEK']
	])('%s %s', (amount, currency, english, french) => {
		expect(plain(annualCost(amount, currency, 'en'))).toBe(english);
		expect(plain(annualCost(amount, currency, 'fr'))).toBe(french);
	});

	it.each(['0.00', 0, '', null, undefined, 'about ten'])('is empty for %s', (amount) => {
		expect(annualCost(amount, '€', 'en')).toBe('');
	});

	it('stays in one line', () => {
		expect(annualCost('1234.50', '€', 'fr')).not.toContain(' ');
		expect(annualCost('999.00', 'CHF', 'en')).not.toContain(' ');
	});
});

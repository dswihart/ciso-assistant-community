import { readFileSync } from 'node:fs';
import { render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import AnnualCost from './AnnualCost.svelte';

const locale = vi.hoisted(() => ({ now: 'en' }));
vi.mock('#paraglide/runtime.js', () => ({ getLocale: () => locale.now }));
vi.mock('#paraglide/messages.js', () => ({
	m: { informationNotAvailable: () => 'Information not available' }
}));
vi.mock('$app/state', () => ({ page: { data: { settings: { currency: '£' } } } }));

const shown = (cell: string | null | undefined, cost: unknown, language = 'en') => {
	locale.now = language;
	const { container } = render(AnnualCost, { props: { cell, meta: { cost } as any } });
	return container.textContent?.trim().replace(/[\u00a0\u202f]/g, ' ');
};

describe('the cell of the column Cost', () => {
	it('shows the amount with the currency of the control', () => {
		expect(shown('2500.00', { currency: '$' })).toBe('$2,500.00');
		expect(shown('2500.00', { currency: '€' }, 'fr')).toBe('2 500,00 €');
	});

	it('takes the currency of the settings when the control names none', () => {
		expect(shown('12.00', {})).toBe('£12.00');
		expect(shown('12.00', 'an old text')).toBe('£12.00');
	});

	it('shows two dashes when there is no cost', () => {
		expect(shown('0.00', null)).toBe('--');
	});

	it.each([[null], [undefined]])('does not call a missing answer (%s) no cost', (cell) => {
		expect(shown(cell, { currency: '€' })).toBe('Information not available');
	});
});

describe('the places that use it', () => {
	const read = (file: string) => readFileSync(`src/${file}`, 'utf8');
	const plans = 'routes/(app)/(internal)';

	it('is the cell of every table of controls', () => {
		expect(read('lib/utils/crud.ts')).toContain("'applied-controls': { annual_cost: AnnualCost }");
	});

	it.each(['compliance-assessments', 'risk-assessments', 'quantitative-risk-studies'])(
		'the plan of %s can be sorted by it',
		(model) => {
			const text = read(`${plans}/${model}/[id=uuid]/action-plan/+server.ts`);
			expect(text).toContain('await planRows(fetch, endpoint, {');
		}
	);

	it('the plan of the findings asks its own address, which adds the cost', () => {
		const page = read(`${plans}/findings-assessments/[id=uuid]/action-plan/+page.svelte`);
		expect(page).toContain('`/findings-assessments/${page.params.id}/action-plan`');
	});
});

import { readFileSync } from 'node:fs';
import { render } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import HeadingText from './HeadingText.svelte';

vi.mock('#paraglide/messages.js', () => ({ m: { forkCostOrder: () => 'By currency first' } }));
vi.mock('$app/state', () => ({ page: { data: { settings: { currency: '€' } } } }));

const meta = (annual_cost: string, currency?: string) => ({
	meta: { annual_cost, cost: { currency } }
});
const hint = (column: string, rows: { meta: any }[]) => {
	const { container } = render(HeadingText, { props: { column, text: 'Cost', rows } });
	expect(container.textContent?.trim()).toBe('Cost');
	return container.querySelector('[title]')?.getAttribute('title') ?? null;
};

it('says how amounts are sorted when there is more than one currency', () => {
	expect(hint('annual_cost', [meta('5.00', '€'), meta('5.00', '$')])).toBe('By currency first');
	expect(hint('annual_cost', [meta('5.00', '€'), meta('5.00')])).toBeNull();
	expect(hint('annual_cost', [])).toBeNull();
	expect(hint('status', [meta('5.00', '€'), meta('5.00', '$')])).toBeNull();
});

it('is the heading of every table', () => {
	const table = readFileSync('src/lib/components/ModelTable/ModelTable.svelte', 'utf8');
	expect(table).toMatch(/<HeadingText\s+column=\{key\}/);
});

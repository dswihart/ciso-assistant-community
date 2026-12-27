import { describe, expect, it } from 'vitest';
import { textUnits, toRem, widthsToRem } from './textUnits';

describe('text sizes in px', () => {
	it.each([
		['10px', '0.625rem'],
		['.5px', '0.03125rem'],
		['600 12px/18px Arial', '600 0.75rem/1.125rem Arial'],
		['clamp(12px, 2vw, 1.5rem)', 'clamp(0.75rem, 2vw, 1.5rem)'],
		['var(--a-10px)', 'var(--a-10px)'],
		['1.5', '1.5']
	])('%s becomes %s', (px, rem) => {
		expect(toRem(px)).toBe(rem);
	});

	it('changes text sizes only', () => {
		const width = { prop: 'width', value: '10px' };
		const size = { prop: 'font-size', value: '10px' };
		textUnits.Declaration(width);
		textUnits.Declaration(size);
		expect([width.value, size.value]).toEqual(['10px', '0.625rem']);
	});
});

describe('the width of the window in @media', () => {
	it.each([
		['screen and (max-width: 1023.98px)', 'screen and (max-width: 63.99875rem)'],
		['(640px <= width < 1024px)', '(40rem <= width < 64rem)'],
		['(min-width: 640px) and (max-height: 600px)', '(min-width: 40rem) and (max-height: 600px)'],
		['screen and (width < 64rem)', 'screen and (width < 64rem)'],
		['(prefers-reduced-motion: reduce)', '(prefers-reduced-motion: reduce)']
	])('%s becomes %s', (px, rem) => {
		expect(widthsToRem(px)).toBe(rem);
		const rule = { params: px };
		textUnits.AtRule.media(rule);
		expect(rule.params).toBe(rem);
	});
});

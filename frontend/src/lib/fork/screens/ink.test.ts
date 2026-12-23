import { describe, expect, it } from 'vitest';
import { inkOn, whiteTextFits } from './ink';

describe('ink', () => {
	// The levels of the 5x5 risk matrix and the result colours: white on amber or green is too faint.
	it.each([
		['#59BBB2', '#0a0a0a'],
		['#F5C481', '#0a0a0a'],
		['#E6686D', '#0a0a0a'],
		['#9ca3af', '#0a0a0a'],
		['#86efac', '#0a0a0a'],
		['#C71E1D', '#ffffff'],
		['#1f2937', '#ffffff']
	])('on %s it writes %s', (background, ink) => {
		expect(inkOn(background)).toBe(ink);
	});

	it('does not take something else for a dark colour', () => {
		expect(whiteTextFits('')).toBe(false);
		expect(whiteTextFits('red')).toBe(false);
	});
});

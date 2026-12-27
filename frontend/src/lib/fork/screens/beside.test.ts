import { afterEach, expect, it } from 'vitest';
import { fitsBeside } from './beside';

afterEach(() => document.documentElement.removeAttribute('style'));

// The row of a questionnaire on a tablet of 1024 and 1180px held sideways, and on a wide window.
it.each([
	[624, 16, true],
	[780, 16, true],
	[616, 24, false],
	[690, 20, false],
	[1200, 24, true],
	[326, 16, false]
])('a row of %i px with letters of %i px: %s', (width, size, fits) => {
	document.documentElement.style.fontSize = `${size}px`;
	expect(fitsBeside(width)).toBe(fits);
});

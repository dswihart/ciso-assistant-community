import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/lib/fork/screens/large-text.css', 'utf8').replace(/\s+/g, ' ');
const large = css.slice(css.indexOf("[data-text='large'] {"));
/** The declarations of the one rule with this selector. */
const rule = (selector: string) => {
	const parts = large.split(`${selector} {`);
	expect(parts, selector).toHaveLength(2);
	return parts[1].slice(0, parts[1].indexOf('}'));
};

describe('large text', () => {
	it('marks the open tab itself where the tabs take more than one row', () => {
		expect(rule("[role='tablist']")).toContain('flex-wrap: wrap;');
		expect(rule("[data-scope='tabs'][data-part='indicator']")).toContain('display: none;');
		expect(rule("[data-scope='tabs'][data-part='trigger'][aria-selected='true']")).toMatch(
			/box-shadow: inset 0 -\dpx/
		);
	});

	it('gives a text that starts at a small width the free room of its line', () => {
		const wraps =
			"& > :is(.flex-1, .min-w-0, .grow, .w-full):not(input, .relative, [class*='h-1'])";
		expect(rule(wraps)).toContain('flex-basis: min(100%, 7rem);');
		expect(rule(wraps)).toContain('flex-grow: 1;');
	});

	it('does not draw the edges between the columns of the control plan, where there are no columns', () => {
		// `.sticky > .grid` alone is stronger than the rule that hides them, and brings them back.
		expect(rule('& .sticky > .grid:not(.absolute)')).toContain('display: flex;');
		expect(large).not.toContain('.sticky > .grid {');
		const page = readFileSync('src/routes/(app)/(internal)/tasks-review/+page.svelte', 'utf8');
		expect(page).toContain('class="pointer-events-none absolute inset-0 grid ');
	});

	it('sets two cards of a form below each other in the wide layout', () => {
		expect(rule('main form .flex-col.sm\\:flex-row')).toContain('flex-direction: column;');
		const form = 'src/routes/(app)/(internal)/risk-scenarios/[id=uuid]/edit/+page.svelte';
		expect(readFileSync(form, 'utf8')).toContain('class="flex flex-col sm:flex-row gap-3"');
	});
});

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

	it('gives the cards of a dashboard and the numbers of a report their room in every window', () => {
		const wide = css.indexOf('@media screen and (width >= 48rem)');
		for (const selector of [
			'main [data-paper-span] > :has(> [data-theme-managed])',
			'main [data-paper-span] > :has(> .h-full + .text-center)',
			'main .overflow-x-auto > table.table-fixed.border-collapse.w-full > colgroup > .w-28'
		]) {
			expect(css.split(`${selector} {`), selector).toHaveLength(2);
			expect(css.indexOf(`${selector} {`)).toBeLessThan(wide);
		}
		expect(rule('main [data-paper-span] > :has(> [data-theme-managed])')).toContain(
			'min-height: min('
		);
		const card = readFileSync('src/lib/components/Dashboard/DashboardGrid.svelte', 'utf8');
		expect(card).toMatch(/data-paper-span=[\s\S]*<div class="flex-1 min-h-0">/);
	});

	it('sets the name of a step above the first label of its part', () => {
		const step = ':is(main, .modal-backdrop) .relative > :is(p, span).absolute.-top-3';
		expect(rule(step)).toContain('position: static;');
		const form = 'src/lib/components/Forms/ModelForm/StakeholderForm.svelte';
		expect(readFileSync(form, 'utf8').match(/<p\s+class="absolute -top-3 /g)).toHaveLength(2);
	});

	it('gives a low chart its height in the narrow layout', () => {
		const narrow = css.slice(0, css.indexOf("[data-text='large'] {"));
		const low = 'main [data-paper-span] > * > [data-theme-managed]';
		expect(narrow).toContain(`${low} { min-height: 160px; }`);
		// Each of the many small charts of one card stays as low as it is.
		document.body.innerHTML = `<main><div data-paper-span="6"><div><b data-theme-managed></b></div>
			<div><div><div><i data-theme-managed></i></div></div></div></div></main>`;
		expect([...document.querySelectorAll(low)].map((one) => one.localName)).toEqual(['b']);
		document.body.innerHTML = '';
	});

	it('breaks a long word of a heading with a hyphen, only where the window is very narrow', () => {
		expect(css).toMatch(/width <= 20rem\) \{ [^{]*:is\(h1, h2, h3, h4\) \{ hyphens: auto;/);
	});

	it('gives four wide pages the layout of a narrow window, where only the text was enlarged', () => {
		const wide = css.slice(css.indexOf('@media screen and (width >= 48rem)'));
		const read = (path: string) => readFileSync(`src/${path}`, 'utf8');
		const pages = 'routes/(app)/(internal)';
		expect(wide).toContain(
			'main [data-paper-grid] { grid-template: none / minmax(0, 1fr) !important;'
		);
		expect(read('lib/components/Dashboard/DashboardGrid.svelte')).toContain('data-paper-grid');
		const report = '.overflow-x-auto > table.table-fixed.border-collapse.w-full { min-width: 66em;';
		expect(wide).toContain(report);
		expect(read(`${pages}/reports/soa/results/+page.svelte`)).toContain(
			'<table class="w-full table-fixed border-collapse">'
		);
		expect(wide).toContain('.compact\\:hidden:has(+ .compact\\:inline) { display: none;');
		expect(read('lib/components/Calendar/Calendar.svelte')).toMatch(
			/flex justify-center[^>]*>\s*<span class="compact:hidden">.*<\/span>\s*<span class="hidden compact:inline">/
		);
		expect(wide).toContain('main .search-page {');
		const search = read(`${pages}/search/+page.svelte`);
		for (const name of [
			'search-page',
			'search-bar',
			'search-input',
			'result-top-row',
			'result-name'
		])
			expect(search).toMatch(new RegExp(`class="${name}[ "]`));
	});
});

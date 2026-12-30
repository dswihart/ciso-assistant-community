import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(`src/${file}`, 'utf8');
const css = read('lib/styles/mobile.css');

describe('mobile.css finds what it is for', () => {
	// An icon that is 44px high pushes the word of its button to a second line.
	it('makes a button higher, not the icon in it', () => {
		const start = css.indexOf("[data-testid='cancel-button']");
		const rule = css.slice(start, css.indexOf('{', start));
		const onIcons = new Set<string>();
		for (const file of globSync('src/**/*.svelte'))
			for (const [, name] of readFileSync(file, 'utf8').matchAll(
				/<i\s[^>]*?data-testid="([\w-]+)"/g
			))
				if (rule.includes(`[data-testid='${name}']`)) onIcons.add(name);
		expect([...onIcons]).toEqual(['edit-button']);
		const mark = "[data-testid='edit-button']";
		expect(rule.split('\n').filter((line) => line.includes(mark))).toEqual([
			`\tdiv:has(> ${mark}, > .btn > i${mark}) .btn,`
		]);
	});

	it.each([
		["[data-testid='risk-matrix']", 'RiskMatrix', 'data-testid="risk-matrix"'],
		["[data-testid='y-label']", 'RiskMatrix', 'data-testid="y-label"'],
		["[data-testid='cell'] > p", 'Cell', 'data-testid="cell"\n\t>\n\t\t{#if dataItemComponent}'],
		['& > .font-mono', 'RiskScenarioItem', '<span class="font-mono text-lg">'],
		["[data-testid='cell'] > p", 'RiskScenarioItem', 'class="whitespace-nowrap compact:']
	])('%s in %s', (rule, component, mark) => {
		expect(css).toContain(rule);
		expect(read(`lib/components/RiskMatrix/${component}.svelte`)).toContain(mark);
	});

	// Without these marks the button "View" of the second audit runs out of the window.
	it('finds the names and the buttons of two audits that are compared', () => {
		expect(css).toContain('main .card > .divide-x > div > .flex:has(> h2 + .btn-sm)');
		// The same height for both names at every width of this part, not only on the narrowest.
		const name = 'main .card > .divide-x > div > .flex > h2:has(+ .btn-sm)';
		expect(css).toContain(`\n\t:root:not([data-text='large']) ${name} {\n\t\tmin-height: 2lh;\n`);
		expect(css).toContain('main .card > .flex:has(> .flex-col > .h4 > .fa-code-compare)');
		const page = read('routes/(app)/(internal)/compliance-assessments/compare/+page.svelte');
		document.body.innerHTML = `<main>${page
			.replace(/<script[\s\S]*?<\/script>/, '')
			.replace(/<(\/?)Anchor/g, '<$1a')
			.replace(/\{[#:/@][^}]*\}/g, '')}</main>`;
		const pairs = document.querySelectorAll(
			'main .card > .divide-x > div > .flex:has(> h2 + .btn-sm)'
		);
		expect([...pairs].map((row) => row.querySelector('h2')!.textContent)).toEqual([
			'{m.baseAudit()}',
			'{m.comparisonAudit()}'
		]);
		expect(document.querySelectorAll(name)).toHaveLength(2);
		expect(
			document.querySelectorAll('main .card > .flex:has(> .flex-col > .h4 > .fa-code-compare) > a')
		).toHaveLength(1);
	});
});

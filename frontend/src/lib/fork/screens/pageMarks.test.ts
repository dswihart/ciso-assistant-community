import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(`src/${file}`, 'utf8');
const css = read('lib/fork/screens/large-text.css');

/**
 * A few rules of the style sheet belong to one page or component. They find it by a mark in its text.
 * When upstream changes that text, the rule would stop working without a word.
 */
describe('large-text.css finds what it is for', () => {
	const audit = 'routes/(app)/(third-party)/compliance-assessments/[id=uuid]';
	const plan = 'routes/(app)/(internal)/tasks-review/+page.svelte';
	it.each([
		["[data-testid='control-plan-grid']", plan, 'data-testid="control-plan-grid"'],
		['td[data-label]', plan, 'data-label={periodName(bucket)}'],
		['span[data-label]', plan, 'data-label={column.label()}'],
		['[data-group-row]', plan, '<tr data-group-row'],
		['.sticky > .grid', plan, 'class="grid items-center gap-x-6'],
		[
			"[data-testid='occurrence-history']",
			'lib/components/TaskOccurrences/OccurrenceHistory.svelte',
			'data-testid="occurrence-history"'
		],
		['td.w-9', 'lib/components/TaskOccurrences/OccurrenceHistory.svelte', '<td class="w-9 '],
		[
			'.flash-card',
			'routes/(app)/(internal)/compliance-assessments/[id=uuid]/flash-mode/+page.svelte',
			'class="flash-card"'
		],
		[
			'.flash-header, .justify-between',
			'routes/(app)/(internal)/applied-controls/flash-mode/+page.svelte',
			'class="flex justify-between items-center"'
		],
		[
			'.flash-header, .justify-between',
			'routes/(app)/(internal)/compliance-assessments/[id=uuid]/flash-mode/+page.svelte',
			'class="flash-header"'
		],
		[
			'.jump-popover',
			'routes/(app)/(internal)/compliance-assessments/[id=uuid]/flash-mode/+page.svelte',
			'class="jump-popover"'
		],
		[
			'#jumpInput',
			'routes/(app)/(internal)/applied-controls/flash-mode/+page.svelte',
			'id="jumpInput"'
		],
		[
			'#jumpInput',
			'routes/(app)/(internal)/compliance-assessments/[id=uuid]/flash-mode/+page.svelte',
			'id="jumpInput"'
		],
		['.min-w-0.min-h-56', `${audit}/+page.svelte`, 'class="min-w-0 min-h-56"'],
		[
			'.rounded-full.h-4',
			`${audit}/TreeViewItemContent.svelte`,
			'rounded-full overflow-hidden h-4'
		],
		[
			'.rounded-sm.h-5',
			`${audit}/table-mode/+page.svelte`,
			'flex flex-1 h-5 overflow-hidden rounded-sm'
		],
		[
			'table.w-auto.border-separate',
			'lib/components/RiskMatrix/Legend.svelte',
			'class="w-auto border-separate"'
		],
		[
			'td .inline-block.truncate',
			'lib/components/ModelTable/field/EvidenceFileName.svelte',
			'inline-block max-w-64 truncate'
		],
		[
			'.w-10.whitespace-nowrap',
			'lib/components/ModelTable/ModelTable.svelte',
			'tabular-nums whitespace-nowrap w-10'
		],
		[
			'.grid-cols-\\[repeat\\(4',
			'routes/(app)/(internal)/risk-scenarios/[id=uuid]/+page.svelte',
			'grid-cols-[repeat(4,minmax(0,max-content))]'
		],
		[
			'div.multiselect > ul.selected > li',
			'app.css',
			'div.multiselect > ul.selected > li > button.remove'
		],
		['[data-chart-names]', 'lib/fork/screens/chartNames.ts', 'dataset.chartNames'],
		['[data-radar-names]', 'lib/fork/screens/chartNames.ts', 'dataset.radarNames'],
		[
			"[data-testid='sidebar-toggle-btn'][aria-expanded='true']",
			'lib/components/SideBar/SideBarToggle.svelte',
			"open ? 'left-[15.3rem]'"
		],
		['.sidebar ~ .ml-64', 'routes/(app)/+layout.svelte', "'ml-64 max-lg:ml-0'"],
		['main .max-xl\\:static', `${audit}/table-mode/+page.svelte`, 'class="sticky max-xl:static'],
		[
			"[data-testid^='y-axis-header']",
			'lib/components/RiskMatrix/RiskMatrix.svelte',
			'data-testid="y-axis-header-'
		],
		['[data-theme-managed]', 'lib/utils/echartsTheme.ts', "'data-theme-managed'"],
		[
			'table.ml-2',
			'routes/(app)/(internal)/task-nodes/[id=uuid]/+page.svelte',
			'<table class="ml-2">'
		]
	])('%s', (selector, file, mark) => {
		expect(css).toContain(selector);
		expect(read(file)).toContain(mark);
	});

	it.each([
		[plan, ['table', 'rowgroup', 'row', 'columnheader', 'cell']],
		['lib/components/RiskMatrix/Legend.svelte', ['table', 'rowgroup', 'row', 'cell']]
	])('%s says what its parts are, since the style takes the table away', (file, roles) => {
		const text = read(file);
		for (const role of roles) expect(text).toContain(`role="${role}"`);
		for (const [tag] of text.matchAll(/<(?:table|thead|tbody|tr|th|td)(?=[\s>])[^>]*/g))
			expect(tag).toContain('role="');
	});

	it('changes nothing in a wide window with the usual text, and nothing on paper', () => {
		const blocks = css
			.replace(/\/\*[\s\S]*?\*\//g, '')
			.trim()
			.split(/(?<=\n\})\n+/);
		expect(blocks.map((block) => block.slice(0, block.indexOf(' {')))).toEqual([
			'@media screen and (width < 64rem)',
			'@media screen',
			'@media screen and (width >= 64rem)'
		]);
		// From 64rem on there is only what stands under the mark for large text.
		for (const block of blocks.slice(1))
			expect(block).toMatch(/^[^{]*\{\n\t\[data-text='large'\] \{\n[\s\S]*\n\t\}\n\}$/);
	});
});

describe('access.css finds the places for dark mode', () => {
	const access = read('lib/fork/screens/access.css');
	it.each([
		[
			"[aria-pressed='true'] > .bg-white\\/25",
			'routes/(app)/(internal)/documents/+page.svelte',
			"? 'bg-white/25'"
		],
		[
			"[role='checkbox'][aria-checked='true'].border",
			'lib/components/Forms/BackgroundCheckbox.svelte',
			'role="checkbox"'
		],
		[
			'input.border-transparent',
			'routes/(app)/(internal)/entities/tiers/+page.svelte',
			'border border-transparent bg-transparent'
		],
		[
			'.opacity-40.transition-opacity',
			'routes/(app)/(internal)/entities/tiers/+page.svelte',
			'opacity-40 transition-opacity'
		],
		[
			'.gauge .gauge-value',
			'routes/(app)/(internal)/analytics/SummaryBriefing.svelte',
			'class="gauge-value"'
		],
		['.bg-indigo-700', 'routes/(app)/(internal)/scoring-assistant/+page.svelte', 'bg-indigo-700']
	])('%s', (selector, file, mark) => {
		expect(access).toContain(selector);
		expect(read(file)).toContain(mark);
	});
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { flowColumns, flowInBox, flowInWindow, flowNames, flowOption, flowSpace } from './flowRoom';

/** Every letter is half as wide as high. */
const measure = (text: string, size: number) => (text.length * size) / 2;
const nodes = (...names: string[]) => names.map((name) => ({ name }));
const findings = {
	title: { text: '' },
	series: [
		{
			type: 'sankey',
			data: nodes('Kind: Audit', 'Kind: Test', 'Severity: Undefined', 'Status: In progress'),
			links: [
				{ source: 0, target: 2, value: 1 },
				{ source: 1, target: 3, value: 1 },
				{ source: 2, target: 3, value: 1 }
			]
		}
	]
};

describe('the columns of a flow', () => {
	it('come from the links, with the end of each flow in the last one', () => {
		const { data, links } = findings.series[0];
		expect(flowColumns(data, links)).toEqual([0, 0, 1, 2]);
	});

	it('come from the names too, and from a column that a node says', () => {
		const links = [
			{ source: 'a', target: 'b' },
			{ source: 'c', target: 'd' },
			{ source: 'b', target: 'd' }
		];
		expect(flowColumns(nodes('a', 'b', 'c', 'd'), links, 'left')).toEqual([0, 1, 0, 2]);
		expect(flowColumns([{ name: 'a', depth: 2 }, { name: 'b' }], [], 'left')).toEqual([2, 0]);
	});
});

describe('a flow chart on a phone', () => {
	const width = 284;
	const option = flowOption(findings, width, measure);
	const [flow] = option.series;

	it('leaves the last names their room at the right', () => {
		expect(flow.right).toBeGreaterThanOrEqual(measure('In progress', 12) + flow.label.distance);
		// ECharts takes an accent for a wide letter and broke "Atténuée" where there was room for it.
		expect(flow.label.overflow).toBeUndefined();
	});

	it('keeps the other names before the next column', () => {
		const step = (width - flow.right - flow.nodeWidth) / 2;
		const long = structuredClone(findings);
		long.series[0].data[0].name = 'Kind: Responsible disclosure of a fault';
		const [wrapped] = flowOption(long, width, measure).series;
		const lines = wrapped.label.formatter(wrapped.data[0]).split('\n');
		expect(lines.length).toBeGreaterThan(1);
		for (const line of lines)
			expect(flow.nodeWidth + flow.label.distance + measure(line, 12)).toBeLessThan(step);
	});

	it('says once above a column what all its names begin with', () => {
		expect(option.title.map((title: any) => title.text)).toEqual(['Kind', 'Severity', 'Status']);
		expect(flow.data.map((node: any) => flow.label.formatter(node))).toEqual([
			'Audit',
			'Test',
			'Undefined',
			'In progress'
		]);
		// The tooltip still has the whole name.
		expect(flow.data[0].name).toBe('Kind: Audit');
	});

	it('gives the last names two lines when the others need the room', () => {
		const flow = (name: string) => {
			const links = [{ source: 0, target: 1 }];
			const series = { type: 'sankey', data: nodes(name, 'Not exploitable'), links };
			const { label } = flowOption({ series }, 280, measure).series;
			return label.formatter({ name: 'Not exploitable' });
		};
		expect(flow('Low')).toBe('Not exploitable');
		expect(flow('Extraordinarilylongword12')).toBe('Not\nexploitable');
	});

	it('can say every name with its number, column by column', () => {
		expect(flowNames(findings)).toEqual([
			['Kind: Audit', 1],
			['Kind: Test', 1],
			['Severity: Undefined', 1],
			['Status: In progress', 2]
		]);
	});

	it('takes smaller letters before a word breaks, and never less than 12px', () => {
		const large = (name: string) => {
			const [series] = findings.series;
			const data = [...series.data.slice(0, 2), { name }, series.data[3]];
			return flowOption({ series: { ...series, data, label: { fontSize: 18 } } }, width, measure)
				.series.label.fontSize;
		};
		expect(large('Severity: Low')).toBeGreaterThan(large('Severity: Undetermined'));
		expect(large('Severity: Unbelievablylong')).toBe(12);
	});

	it('leaves a chart alone that has its own edges or no flow', () => {
		const own = { series: [{ ...findings.series[0], left: 8 }] };
		expect(flowOption(own, width, measure)).toBe(own);
		expect(flowOption({ series: [{ type: 'pie' }] }, width, measure)).toEqual({
			series: [{ type: 'pie' }]
		});
		expect(flowOption(findings, 0, measure)).toBe(findings);
	});

	it('is used by every chart in the narrow layout', () => {
		const theme = readFileSync('src/lib/utils/echartsTheme.ts', 'utf8');
		expect(theme).toContain('built = flowOption(readable, builtWidth);');
		expect(theme).toContain('listBelow(container, flowNames(readable));');
	});
});

describe('a flow chart in a wider window', () => {
	const data = [
		{ name: 'Address', depth: 0 },
		{ name: 'Processing: Newsletter', depth: 1 },
		{ name: 'Legal basis: Contract performance', depth: 2 }
	];
	const links = [
		{ source: 0, target: 1, value: 1 },
		{ source: 1, target: 2, value: 1 }
	];
	const option = { title: { text: 'Flow' }, series: [{ type: 'sankey', top: 48, data, links }] };
	const last = measure(data[2].name, 12);

	it('leaves the last names the room that they need', () => {
		const { series, title } = flowInWindow(option, 780, measure);
		expect(series[0].right).toBeGreaterThanOrEqual(last + series[0].label.distance);
		expect(series[0].top).toBe(48);
		expect(title).toBe(option.title);
	});

	it('has the usual edges where they fit', () => {
		const [flow] = flowInWindow(option, 1600, measure).series;
		expect(flow).toMatchObject({ left: '5%', right: '20%', top: 48 });
		expect(flow.label.formatter({ name: data[2].name })).toBe(data[2].name);
		expect(flowInWindow(option, 0, measure)).toBe(option);
	});

	it('is the data flow of the privacy page, which names no edges for a phone', () => {
		const chart = readFileSync('src/lib/components/Chart/GDPRSankeyChart.svelte', 'utf8');
		expect(chart).toContain(
			'compact ? option : flowInBox(flowInWindow(option, el.clientWidth), el)'
		);
		expect(chart).not.toMatch(/\b(left|right): 8/);
	});
});

describe('a flow chart with many names', () => {
	const kinds = Array.from({ length: 30 }, (_, i) => ({ name: `Kind of data number ${i}` }));
	const data = [...kinds, { name: 'Newsletter' }];
	const links = kinds.map((_, i) => ({ source: i, target: 30, value: 1 }));
	const one = { type: 'sankey', top: 48, bottom: 16, nodeGap: 10, data, links };
	const label = {
		lineHeight: 14,
		formatter: ({ name }: any) => name.replace('number', '\nnumber')
	};

	it('has a bar and the lines of one name between two names', () => {
		const { flow, height } = flowSpace({ ...one, label });
		expect(flow.nodeGap).toBe(28);
		expect(height - flow.top - flow.bottom).toBeGreaterThan(29 * 28);
		expect(flowSpace({ ...one, label: { lineHeight: 10 } }).flow.nodeGap).toBe(10);
	});

	it('makes a low box higher', () => {
		const box = document.createElement('div');
		flowInBox({ series: [{ ...one, label }] }, box);
		expect(parseInt(box.style.minHeight)).toBeGreaterThan(29 * 28);
		const none = { series: [] };
		expect(flowInBox(none, box)).toBe(none);
	});
});

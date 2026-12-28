import { readFileSync } from 'node:fs';
import * as echarts from 'echarts';
import { describe, expect, it } from 'vitest';
import { optionInCard, usualOption, widgetRoom, withHidden } from './widgetRoom';

/** Every letter is half as wide as high. */
const measure = (text: unknown, size = 12) => (String(text).length * size) / 2;
const RESULTS = ['Not assessed', 'Partially compliant', 'Non compliant', 'Compliant'];
const pie = (names: string[], legend: any, center: string[], radius: any = ['40%', '70%']) => ({
	legend,
	series: [{ type: 'pie', radius, center, data: names.map((name) => ({ name, value: 1 })) }]
});
const column = { show: true, orient: 'vertical', right: 10, top: 'center', type: 'scroll' };
const row = { show: true, orient: 'horizontal', bottom: 10 };

/** The edges of the ring and the room that its legend leaves, in px. */
function placed(option: any, width: number, height: number) {
	const [ring] = option.series;
	const part = (text: string, whole: number) => (parseFloat(text) / 100) * whole;
	const outer = part([ring.radius].flat().at(-1), Math.min(width, height) / 2);
	const [x, y] = [part(ring.center[0], width), part(ring.center[1], height)];
	const names = ring.data.map((one: any) => one.name);
	const beside = option.legend.orient === 'vertical';
	const longest = Math.max(...names.map((name: string) => measure(name)));
	return {
		outer,
		left: x - outer,
		right: x + outer,
		top: y - outer,
		bottom: y + outer,
		roomRight: beside ? width - longest - 40 : width,
		roomBottom: beside ? height : height - (option.legend.bottom || 0) - 14
	};
}

describe('a ring in a card of a dashboard', () => {
	// Three, four, six and two of twelve columns in a window of 1280 px, and a card that is one row high.
	it.each([
		[190, 220],
		[260, 220],
		[420, 220],
		[120, 220],
		[190, 66],
		[260, 66],
		[420, 66]
	])('lies beside or above its legend in %i x %i', (width, height) => {
		for (const [names, legend, center] of [
			[RESULTS, column, ['40%', '50%']],
			[['Actual', 'Remaining'], row, ['50%', '45%']]
		] as const)
			for (const radius of [['40%', '70%'], '70%']) {
				const given = pie([...names], legend, [...center], radius);
				const at = placed(widgetRoom(given, width, height, measure), width, height);
				expect(at.right).toBeLessThanOrEqual(at.roomRight);
				expect(at.bottom).toBeLessThanOrEqual(at.roomBottom);
				expect(at.left).toBeGreaterThanOrEqual(0);
				expect(at.top).toBeGreaterThanOrEqual(0);
				expect(at.outer).toBeGreaterThanOrEqual(15);
			}
	});

	it('stays as it was where there is room, without a legend, and without a known size', () => {
		const given = pie(RESULTS, column, ['40%', '50%']);
		expect(widgetRoom(given, 700, 220, measure)).toBe(given);
		expect(widgetRoom(given, 0, 0, measure)).toBe(given);
		const bare = pie(RESULTS, { show: false }, ['40%', '50%']);
		expect(widgetRoom(bare, 190, 220, measure)).toBe(bare);
	});
});

describe('a chart with axes', () => {
	const lines = (names: string[] = []) => ({
		grid: { top: 30, right: names.length ? 100 : 20, bottom: 60, left: 50 },
		xAxis: { type: 'time', axisLabel: { rotate: 45 } },
		yAxis: { type: 'value' },
		...(names.length && { legend: column }),
		series: names.length
			? names.map((name) => ({ type: 'bar', name }))
			: [{ type: 'line', markLine: {} }]
	});

	it('keeps a height for its lines in a low card', () => {
		const { grid, xAxis, yAxis } = widgetRoom(lines(), 300, 66, measure);
		expect(66 - grid.top - grid.bottom).toBeGreaterThanOrEqual(20);
		expect(xAxis.axisLabel).toMatchObject({ rotate: 0, hideOverlap: true });
		expect(yAxis.splitNumber).toBe(1);
		// The usual card is not changed.
		expect(widgetRoom(lines(), 300, 220, measure)).toEqual(lines());
	});

	it('gives the names of its bars their room at the side or below', () => {
		const wide = widgetRoom(lines(RESULTS), 700, 220, measure);
		expect(wide.grid.right).toBeGreaterThanOrEqual(measure('Partially compliant') + 40);
		expect(wide.legend.orient).toBe('vertical');
		const narrow = widgetRoom(lines(RESULTS), 300, 220, measure);
		expect(narrow.legend).toMatchObject({ orient: 'horizontal', bottom: 0 });
		expect(narrow.grid.bottom).toBeGreaterThan(60);
		const low = widgetRoom(lines(RESULTS), 300, 66, measure);
		expect(low.legend.orient).toBe('vertical');
		expect(low.legend.textStyle.width + 55).toBeLessThanOrEqual(low.grid.right);
	});

	it('keeps the name of a target inside a very narrow card', () => {
		const label = { formatter: 'Target: 80', position: 'insideEndTop' };
		const given = { ...lines(), series: [{ type: 'line', markLine: { label } }] };
		// 60 px of text and the end of the line at 45 px.
		const [narrow] = widgetRoom(given, 65, 180, measure).series;
		expect(narrow.markLine.label).toEqual({ ...label, distance: [-17, 5] });
		expect(widgetRoom(given, 75, 180, measure).series[0].markLine.label.distance).toEqual([-7, 5]);
		expect(widgetRoom(given, 300, 180, measure).series).toEqual(given.series);
	});

	it('leaves a sparkline alone', () => {
		const spark = { grid: { top: 5 }, xAxis: { show: false }, series: [{ type: 'line' }] };
		expect(widgetRoom(spark, 300, 66, measure)).toBe(spark);
	});
});

it('shows only the value and the target of a very small gauge', () => {
	const given = {
		series: [
			{
				type: 'gauge',
				radius: '90%',
				progress: { show: true, width: 20 },
				axisLine: { lineStyle: { width: 20, color: [] } },
				pointer: { show: true },
				axisLabel: { distance: 30 },
				title: { fontSize: 12 },
				detail: { fontSize: 20, formatter: (value: number) => `${value}%` },
				data: [{ value: 66.7, name: 'Target: 80%' }]
			}
		]
	};
	const [small] = widgetRoom(given, 190, 66).series;
	expect(small).toMatchObject({ pointer: { show: false }, axisLabel: { show: false } });
	expect(small.progress.width).toBeLessThan(20);
	expect(small.axisLine.lineStyle).toEqual({ width: small.progress.width, color: [] });
	expect(small.detail.fontSize).toBeLessThan(20);
	expect(widgetRoom(given, 300, 220)).toBe(given);
	const box = { clientWidth: 270, clientHeight: 160 } as HTMLElement;
	expect(optionInCard(box, given, true).series[0].pointer.show).toBe(false);
});

it('leaves the option as it was for paper, and in the narrow layout', () => {
	const box = document.createElement('div');
	Object.defineProperty(box, 'clientWidth', { value: 190 });
	Object.defineProperty(box, 'clientHeight', { value: 220 });
	const given = pie(RESULTS, column, ['40%', '50%']);
	expect(optionInCard(box, given, false).series[0].center).not.toEqual(['40%', '50%']);
	const chart = { getOption: () => ({}) };
	expect(usualOption(box, chart)).toEqual({ ...given, backgroundColor: 'transparent' });
	expect(optionInCard(box, given, true)).toBe(given);
	expect(usualOption(box, chart)).toBeUndefined();
	const paper = readFileSync('src/lib/fork/screens/paperDashboard.ts', 'utf8');
	expect(paper).toContain('usualOption(box, chart) ?? chart.getOption()');
});

it('keeps hidden what the person has hidden in the legend, in another size and on paper', () => {
	const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 400, height: 220 });
	const given = pie(RESULTS, column, ['40%', '50%']);
	chart.setOption(given);
	chart.dispatchAction({ type: 'legendUnSelect', name: 'Compliant' });
	const box = document.createElement('div');
	optionInCard(box, given, false);
	for (const option of [withHidden(given, chart), usualOption(box, chart)])
		expect(option.legend).toMatchObject({ ...column, selected: { Compliant: false } });
	expect(withHidden({ series: [] }, chart)).toEqual({ series: [] });
	chart.dispose();
	const widget = readFileSync('src/lib/components/Chart/DashboardWidgetChart.svelte', 'utf8');
	expect(widget).toMatch(/withHidden\(option\(\), c\);\s*c\.clear\(\);/);
});

it('is used by the widgets, whose target stands inside the chart in every window', () => {
	const chart = readFileSync('src/lib/components/Chart/DashboardWidgetChart.svelte', 'utf8');
	expect(chart).toContain('optionInCard(container, getChartOption(echarts), isCompactViewport())');
	expect(chart).toMatch(/const targetLabel = \{[^;]*position: 'insideEndTop'\s*\};/);
});

import { readFileSync } from 'node:fs';
import { render } from '@testing-library/svelte';
import * as echarts from 'echarts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DashboardGrid from '#lib/components/Dashboard/DashboardGrid.svelte';
import {
	cardWidth,
	drawingHeight,
	paperBands,
	paperCharts,
	paperHeight,
	paperOption,
	paperPairs,
	PAPER_WIDTHS
} from './paperDashboard.js';

// The generated translations are tens of MB, and only the cards matter here.
vi.mock('#paraglide/messages.js', () => ({
	m: new Proxy({}, { get: (_, key) => () => String(key), has: () => true })
}));
vi.mock('#lib/utils/crud.js', () => ({ URL_MODEL_MAP: {} }));
vi.mock('#lib/fork/screens/widgetWords.js', () => ({
	chartTypeName: (type: string) => type,
	timeRangeName: (range: string) => range
}));
vi.mock('#lib/components/Chart/DashboardWidgetChart.svelte', async () => ({
	default: (await import('./CountryName.svelte')).default
}));
vi.mock('./countryNames.js', () => ({ countryName: () => '' }));
vi.mock('#paraglide/runtime.js', () => ({ getLocale: () => 'en' }));

const widget = (id: string, x: number, y: number, width: number, height: number) => ({
	id,
	title: id,
	chart_type: 'line',
	position_x: x,
	position_y: y,
	width,
	height
});
// The demo dashboard "Product security (CRA)", the one that printed worst.
const cra = [
	widget('text', 0, 0, 12, 1),
	widget('gauge', 0, 1, 4, 2),
	widget('kpi-1', 4, 1, 4, 2),
	widget('kpi-2', 8, 1, 4, 2),
	widget('line', 0, 3, 6, 3),
	widget('area', 6, 3, 6, 3),
	widget('spark', 0, 6, 12, 2)
];
const names = (widgets: any[]) => paperBands(widgets).map((b) => b.widgets.map((w) => w.id));

afterEach(() => {
	document.body.innerHTML = '';
});

describe('the bands of a dashboard', () => {
	it('are the rows that no widget crosses', () => {
		expect(names(cra)).toEqual([
			['text'],
			['gauge', 'kpi-1', 'kpi-2'],
			['line', 'area'],
			['spark']
		]);
		expect(paperBands(cra).map((band) => band.places.map(({ row }) => row))).toEqual([
			[0],
			[0, 0, 0],
			[0, 0],
			[0]
		]);
		expect(paperBands(cra).map((band) => band.rows)).toEqual([1, 2, 3, 2]);
	});

	it('keep a high widget together with everything beside it', () => {
		const high = [widget('a', 0, 0, 6, 4), widget('b', 6, 0, 6, 2), widget('c', 6, 2, 6, 2)];
		expect(names([...high, widget('d', 0, 5, 12, 1)])).toEqual([['a', 'b', 'c'], ['d']]);
	});

	it('come from top to bottom, and leave the given list as it is', () => {
		const mixed = [widget('low', 0, 4, 6, 2), widget('up', 0, 0, 6, 2)];
		expect(names(mixed)).toEqual([['up'], ['low']]);
		expect(mixed[0].id).toBe('low');
		expect(names([])).toEqual([]);
	});
});

describe('a band that is higher than a page', () => {
	/** All cards stand in their columns, no two on the same place, and in no band more than five rows. */
	function check(widgets: any[]) {
		const bands = paperBands(widgets);
		expect(bands.flatMap((band) => band.widgets).length).toBe(widgets.length);
		for (const { rows, widgets: cards, places } of bands) {
			expect(rows).toBeLessThanOrEqual(5);
			expect(Math.max(...places.map((place) => place.row + place.rows))).toBe(rows);
			cards.forEach((a, i) =>
				cards.slice(i + 1).forEach((b, k) => {
					const beside =
						a.position_x + a.width <= b.position_x || b.position_x + b.width <= a.position_x;
					const [p, q] = [places[i], places[i + 1 + k]];
					expect(beside || p.row + p.rows <= q.row || q.row + q.rows <= p.row).toBe(true);
				})
			);
		}
		return bands;
	}

	it('is given in several where the cards end at different rows all the way down', () => {
		const wall = [
			widget('a', 0, 0, 6, 2),
			widget('b', 6, 0, 6, 3),
			widget('c', 0, 2, 6, 3),
			widget('d', 6, 3, 6, 3),
			widget('e', 0, 5, 6, 3),
			widget('f', 6, 6, 6, 3)
		];
		check(wall);
		// The first one is lower, so that it fits below the title of the dashboard.
		expect(names(wall)).toEqual([
			['a', 'b'],
			['c', 'd'],
			['e', 'f']
		]);
	});

	it('keeps small cards beside a very high one', () => {
		const high = [
			widget('high', 0, 1, 6, 12),
			...[1, 3, 5, 7, 9, 11].map((y) => widget(`s${y}`, 6, y, 6, 2))
		];
		const bands = check([widget('text', 0, 0, 12, 1), ...high]);
		expect(bands.map((band) => band.widgets.length)).toEqual([1, 3, 2, 2]);
		expect(bands[1].places).toEqual([
			{ row: 0, rows: 5 },
			{ row: 0, rows: 2 },
			{ row: 2, rows: 2 }
		]);
	});

	it('is not lower than its cards, also where they stood over each other', () => {
		check([widget('a', 0, 0, 6, 3), widget('b', 3, 1, 6, 3), widget('c', 0, 2, 12, 9)]);
		check([widget('alone', 0, 0, 12, 40)]);
	});
});

describe('the rows for large text', () => {
	const kind = (chart_type: string, width: number) => ({
		...widget(chart_type, 0, 0, width, 2),
		chart_type
	});

	it('have two cards of up to half the width, or one card', () => {
		expect(paperBands(cra).map((band) => band.pairs)).toEqual([
			[[0]],
			[[0, 1], [2]],
			[[0, 1]],
			[[0]]
		]);
		expect(paperPairs([kind('line', 6), kind('bar', 7), kind('line', 3), kind('line', 6)])).toEqual(
			[[0], [1], [2, 3]]
		);
		expect(paperPairs([])).toEqual([]);
	});

	it('give the whole width to a table, a text and a set of small charts', () => {
		for (const type of ['table', 'text', 'small_multiples'])
			expect(paperPairs([kind(type, 4), kind('line', 4), kind('line', 4)])).toEqual([[0], [1, 2]]);
	});
});

describe('the grid', () => {
	it('has the same places on the screen as before, and places inside the band for the paper', () => {
		const { container } = render(DashboardGrid, { props: { widgets: cra } });
		const bands = [...container.querySelectorAll('[data-paper-grid] > [data-paper-band]')];
		const cards = (box: Element) => box.querySelectorAll('[data-paper-span]').length;
		expect(bands.map(cards)).toEqual([1, 3, 2, 1]);
		const pairs = [...container.querySelectorAll('[data-paper-band] > [data-paper-pair]')];
		expect(pairs.map(cards)).toEqual([1, 2, 1, 2, 1]);
		// Without a box of its own a band or a pair changes nothing on the screen.
		expect([...bands, ...pairs].every((box) => box.classList.contains('contents'))).toBe(true);
		const styles = [...container.querySelectorAll<HTMLElement>('[data-paper-span]')].map((card) =>
			card.getAttribute('style')!.replace(/\s+/g, ' ')
		);
		expect(styles[5]).toContain(
			'grid-column: 7 / span 6; grid-row: 4 / span 3; min-height: 450px;'
		);
		expect(styles[5]).toContain('--paper-row: 1 / span 3;');
		expect(styles[6]).toContain('grid-row: 7 / span 2;');
		expect(styles[6]).toContain('--paper-row: 1 / span 2;');
	});
});

describe('the charts on paper', () => {
	/** A card with a chart as large as in a window of 1440 px. */
	function card(span: number, width: number, height: number) {
		const box = document.createElement('div');
		box.innerHTML = `<div data-paper-span="${span}" data-paper-height="3"><div data-theme-managed></div></div>`;
		document.body.append(box);
		const holder = box.querySelector<HTMLElement>('[data-theme-managed]')!;
		Object.defineProperty(holder, 'clientWidth', { value: width });
		Object.defineProperty(holder, 'clientHeight', { value: height });
		Object.defineProperty(holder.parentElement, 'clientWidth', { value: width });
		const chart = echarts.init(holder, null, { renderer: 'svg', width, height });
		chart.setOption({
			xAxis: { type: 'category', data: ['one', 'two'] },
			yAxis: {},
			series: [
				{
					type: 'bar',
					data: [1, 2],
					itemStyle: {
						color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
							{ offset: 0, color: '#123456' },
							{ offset: 1, color: '#654321' }
						])
					}
				}
			]
		});
		return { box, chart };
	}
	async function printing(box: HTMLElement) {
		const action = paperCharts(box);
		await vi.dynamicImportSettled();
		window.dispatchEvent(new Event('beforeprint'));
		return action;
	}
	const drawings = (box: HTMLElement) => [
		...box.querySelectorAll<HTMLElement>('[data-paper-drawing]')
	];

	it('are drawn as wide as their card is on upright paper and on paper held sideways', async () => {
		const { box, chart } = card(6, 500, 370);
		await printing(box);
		expect(drawings(box).map((one) => one.dataset.paperDrawing)).toEqual(['upright', 'sideways']);
		const views = drawings(box).map((one) =>
			one.querySelector('svg')!.getAttribute('viewBox')!.split(' ').map(Number)
		);
		expect(views).toEqual([
			[0, 0, 288, 296],
			[0, 0, 435, 296]
		]);
		expect(views[0][2]).toBe(cardWidth(6, PAPER_WIDTHS.upright));
		// Large text leaves a chart little room in the window. On paper it is as high as with small text.
		const { box: large } = card(6, 500, 90);
		await printing(large);
		expect(drawings(large)[0].querySelector('svg')!.getAttribute('height')).toBe('296');
		// The chart of the screen is still there, in its size, for the time after the print.
		expect(chart.getWidth()).toBe(500);
		expect(box.querySelector('[data-theme-managed] svg')).not.toBeNull();
	});

	it('have half of the paper with large text, or all of it when they are alone in their row', async () => {
		document.documentElement.dataset.paperText = 'large';
		const wide = async (span: number, alone = false) => {
			const { box } = card(span, 200, 100);
			if (!alone) box.append(document.createElement('div'));
			await printing(box);
			return Number(drawings(box)[0].querySelector('svg')!.getAttribute('width'));
		};
		expect([await wide(3), await wide(6), await wide(8)]).toEqual([306, 306, 648]);
		expect(await wide(3, true)).toBe(648);
		delete document.documentElement.dataset.paperText;
	});

	it('have larger letters, and are low on paper held sideways, when the text is twice as large', async () => {
		document.documentElement.dataset.paperText = 'large';
		document.documentElement.style.fontSize = '32px';
		const { box, chart } = card(8, 200, 100);
		chart.setOption({ grid: { top: 30, bottom: 50 } });
		await printing(box);
		const { box: high } = card(8, 200, 100);
		high.querySelector<HTMLElement>('[data-paper-span]')!.dataset.paperHeight = '5';
		await printing(high);
		document.documentElement.style.fontSize = '';
		delete document.documentElement.dataset.paperText;
		const size = (one: HTMLElement, side: string) =>
			Number(one.querySelector('svg')!.getAttribute(side));
		const [upright, sideways] = drawings(box);
		// The space around the words does not grow with them: 672 less two times 12. The letters are 1.45 times as large.
		expect(cardWidth(12, 672, 12)).toBe(648);
		expect(size(upright, 'width')).toBe(Math.round(648 / 1.45));
		// Held sideways at most 270 px high, so that a row of numbers has room on the page as well.
		expect([size(upright, 'height'), size(sideways, 'height')]).toEqual([204, 186]);
		// What somebody has made high stays high.
		expect(size(drawings(high)[1], 'height')).toBeGreaterThan(270);
	});

	it('have as many numbers beside them as there is room for, with large text only', () => {
		const bars = {
			grid: [{ top: 30, bottom: 60 }],
			yAxis: [{ type: 'value' }],
			series: [{ type: 'bar' }]
		};
		expect(paperOption(bars, 400, 160)).toBe(bars);
		expect(paperOption(bars, 400, 160, true).yAxis[0].splitNumber).toBe(2);
		expect(paperOption(bars, 400, 400, true).yAxis[0].splitNumber).toBe(5);
		const spark = { grid: [{ top: 5, bottom: 5 }], series: [{ type: 'line' }] };
		expect(paperOption(spark, 400, 100, true)).toBe(spark);
	});

	it('keep long dates away from the names below them, with large text', () => {
		const option = {
			legend: [{ show: true, orient: 'horizontal' }],
			grid: [{ top: 30, bottom: 60 }],
			series: [{ type: 'bar', name: 'Compliant' }]
		};
		const height = paperHeight(option, 400, 100, true);
		const { grid } = paperOption(option, 400, height, true);
		expect(grid[0].bottom).toBe(28 + 66);
		expect(height - grid[0].top - grid[0].bottom).toBe(80);
	});

	it('are made lower and not smaller where a band has the whole page', async () => {
		const { box } = card(6, 500, 370);
		const parent = box.querySelector<HTMLElement>('[data-paper-span]')!;
		parent.dataset.paperHeight = '5';
		const band = document.createElement('div');
		band.dataset.paperBand = '';
		band.dataset.paperRows = '5';
		parent.before(band);
		band.append(parent);
		await printing(box);
		const heights = drawings(box).map((one) =>
			Number(one.querySelector('svg')!.getAttribute('height'))
		);
		expect(heights).toEqual([568, 496]);
		// On a page that is still lower the letters keep at least 0.7 of their size.
		expect(drawings(box)[0].querySelector('svg')!.style.maxHeight).toContain('max(398px');
	});

	it('do not lose their colours because of an id that stands twice', async () => {
		const { box } = card(6, 500, 370);
		await printing(box);
		const ids = [...box.querySelectorAll('svg [id]')].map((element) => element.id);
		expect(ids.length).toBeGreaterThanOrEqual(3);
		expect(new Set(ids).size).toBe(ids.length);
		for (const one of drawings(box)) {
			const used = one.innerHTML.match(/url\(#([^)]+)\)/)![1];
			expect(one.querySelector(`[id="${used}"]`)).not.toBeNull();
		}
	});

	it('are there once, and only while the browser prints', async () => {
		const { box } = card(12, 900, 200);
		const action = await printing(box);
		expect(drawings(box)).toHaveLength(2);
		window.dispatchEvent(new Event('afterprint'));
		expect(drawings(box)).toHaveLength(0);
		action.destroy();
		window.dispatchEvent(new Event('beforeprint'));
		expect(drawings(box)).toHaveLength(0);
	});

	it('stay for a second print that began before the first one told its end', async () => {
		const { box } = card(12, 900, 200);
		const action = await printing(box);
		const tell = (what: string) => window.dispatchEvent(new Event(what));
		tell('beforeprint');
		expect(drawings(box)).toHaveLength(2);
		tell('afterprint');
		expect(drawings(box)).toHaveLength(2);
		tell('afterprint');
		expect(drawings(box)).toHaveLength(0);
		// An end too many does not count for the next print.
		tell('afterprint');
		tell('beforeprint');
		expect(drawings(box)).toHaveLength(2);
		action.destroy();
		expect(drawings(box)).toHaveLength(0);
	});

	it('leave the charts of the screen in the width of their cards', async () => {
		const { box, chart } = card(6, 500, 370);
		const action = await printing(box);
		// Built anew while the page still had the width of the paper.
		chart.resize({ width: 310 });
		window.dispatchEvent(new Event('afterprint'));
		await vi.waitFor(() => expect(chart.getWidth()).toBe(500));
		action.destroy();
	});

	it('go away after a while when the browser never tells the end', async () => {
		const { box } = card(12, 900, 200);
		const action = paperCharts(box);
		await vi.dynamicImportSettled();
		vi.useFakeTimers();
		window.dispatchEvent(new Event('beforeprint'));
		vi.advanceTimersByTime(9 * 60 * 1000);
		expect(drawings(box)).toHaveLength(2);
		vi.advanceTimersByTime(2 * 60 * 1000);
		expect(drawings(box)).toHaveLength(0);
		vi.useRealTimers();
		action.destroy();
	});

	it('show the whole legend, below the ring where the card is narrow', () => {
		const names = ['Compliant', 'Partially compliant', 'Non compliant', 'Not applicable'];
		const option = {
			legend: [{ show: true, type: 'scroll', orient: 'vertical', right: 10, top: 'center' }],
			series: [{ type: 'pie', radius: ['40%', '70%'], data: names.map((name) => ({ name })) }]
		};
		const wide = paperOption(option, 600, 300);
		expect(wide.legend[0]).toMatchObject({ type: 'plain', orient: 'vertical', right: 10 });
		expect(wide.series).toBe(option.series);

		const { legend, series } = paperOption(option, 280, 300);
		expect(legend[0]).toMatchObject({ type: 'plain', orient: 'horizontal', bottom: 0 });
		// Three lines of names below, and the ring ends above them.
		expect(series[0].center[1] + series[0].radius[1]).toBeLessThan(300 - 3 * 20);
		expect(paperOption({ series: [] }, 280, 300)).toEqual({ series: [] });

		// Bars and areas have only 100 px beside them, also in a wide card.
		const bars = {
			...option,
			grid: [{ right: 100, bottom: 60 }],
			series: [{ type: 'bar', name: 'Non compliant' }]
		};
		expect(paperOption(bars, 300, 300)).toMatchObject({
			legend: [{ orient: 'horizontal' }],
			grid: [{ right: 16, bottom: 84 }]
		});
		// Beside a wide one the names get the room they need.
		expect(paperOption(bars, 600, 300)).toMatchObject({
			legend: [{ orient: 'vertical' }],
			grid: [{ right: 13 * 6 + 50, bottom: 56 }]
		});
	});

	it('leave the bars room above the dates and the names, also in the lowest cards', () => {
		const names = [
			'Compliant',
			'Partially compliant',
			'Non compliant',
			'Not applicable',
			'Not assessed'
		];
		for (const orient of ['vertical', 'horizontal'])
			for (const type of ['bar', 'line'])
				for (const [span, rows] of [
					[4, 2],
					[6, 2],
					[12, 2],
					[3, 1],
					[12, 4]
				])
					for (const paper of Object.values(PAPER_WIDTHS)) {
						const option = {
							legend: [{ show: true, orient }],
							grid: [{ top: 30, right: 100, bottom: 60, left: 50 }],
							series: names.map((name) => ({ type, name }))
						};
						const width = cardWidth(span, paper);
						const height = paperHeight(option, width, drawingHeight(rows));
						const { grid } = paperOption(option, width, height);
						expect(height - grid[0].top - grid[0].bottom).toBeGreaterThanOrEqual(80);
						expect(width - grid[0].left - grid[0].right).toBeGreaterThanOrEqual(50);
					}
	});

	it('are as high as wanted where nothing lacks room', () => {
		const line = { grid: [{ top: 30, bottom: 60 }], series: [{ type: 'line' }] };
		expect(paperHeight(line, 288, drawingHeight(2))).toBe(160);
		expect(paperHeight(line, 288, 90)).toBe(160);
		const spark = { grid: [{ top: 5, bottom: 5 }], series: [{ type: 'line' }] };
		expect(paperHeight(spark, 288, 120)).toBe(120);
	});

	it('do not put the numbers of a small gauge on one spot', () => {
		const gauge = { series: [{ type: 'gauge', axisLabel: { distance: 30, fontSize: 10 } }] };
		expect(paperOption(gauge, 500, 300)).toBe(gauge);
		expect(paperOption(gauge, 176, 160).series[0].axisLabel).toEqual({
			distance: 18,
			fontSize: 10
		});
		expect(paperOption(gauge, 120, 160).series[0].axisLabel.show).toBe(false);
		expect(paperOption(gauge, 120, 160).series[0].pointer.length).toBe('40%');
		// The middle is higher than on the screen: the target below it was cut off at the edge.
		expect(paperOption(gauge, 176, 107).series[0].center).toEqual(['50%', '54%']);
	});

	it('keep the name of the target line inside', () => {
		const label = { formatter: 'Target: 5' };
		const option = { series: [{ type: 'line', markLine: { data: [{ yAxis: 5, label }] } }, {}] };
		const { series } = paperOption(option, 300, 300);
		expect(series[0].markLine.data[0].label).toEqual({ ...label, position: 'insideEndTop' });
		expect(series[1]).toEqual({});
	});

	it('stay as on the screen when a chart cannot be drawn again', async () => {
		const { box, chart } = card(6, 500, 370);
		chart.getOption = () => {
			throw new Error('no');
		};
		await printing(box);
		expect(drawings(box)).toHaveLength(0);
		expect(box.querySelector('[data-theme-managed] svg')).not.toBeNull();
	});
});

describe('paperDashboard.css', () => {
	const css = readFileSync('src/lib/fork/screens/paperDashboard.css', 'utf8').replace(
		/\/\*.*?\*\//gs,
		''
	);
	it('is for paper only, and hides the drawings on the screen', () => {
		const [screen, print] = css.trim().split(/^(?=@media print \{)/m);
		expect(screen.replace(/\s+/g, ' ').trim()).toBe(
			'@media screen { [data-paper-drawing] { display: none; } }'
		);
		expect(print.match(/^\S/gm)).toEqual(['@', '}']);
	});
	it('keeps a band, a card, a row of a table and a pair whole', () => {
		expect(css.match(/break-inside: avoid/g)).toHaveLength(4);
	});
	it('breaks a band between its pairs with large text only', () => {
		const large = css.slice(css.indexOf(":root[data-paper-text='large'] {"));
		expect(large).toMatch(/\[data-paper-band\] \{\s*display: block;\s*break-inside: auto;/);
		expect(css.match(/\[data-paper-pair\]/g)).toHaveLength(1);
		// The same as LARGE_GAP and the padding of a card (`p-4`) in paperDashboard.ts.
		expect(large).toContain('--spacing: 3px;');
		expect(large).toContain('gap: 12px;');
	});
	it('does not join the two drawings with a rule of higher specificity', () => {
		// The build writes `a:has(b), c` as `:is(a:has(b), c)`, and then no chart was there sideways.
		expect(css).toMatch(/\}\s*\[data-paper-drawing='sideways'\] \{\s*display: none;/);
	});
	it('asks the grid for the width of the paper, because WebKit gives the width of the window', () => {
		expect(css).toContain('container-type: inline-size');
		expect(css).toContain('@container (width >= 765px)');
		expect(css).not.toMatch(/@media[^{]*width/);
	});
	it('finds the marks in the page', () => {
		const page = 'src/routes/(app)/(internal)/dashboards/[id=uuid]/+page.svelte';
		expect(readFileSync(page, 'utf8')).toContain('dashboard-print');
		expect(readFileSync('src/routes/(app)/+layout.svelte', 'utf8')).toContain('min-h-dvh');
		expect(readFileSync('src/lib/fork/screens/textSize.ts', 'utf8')).toContain('dataset.paperText');
		// The mark for the screen is not there in a wide window, and a sheet is narrow all the same.
		expect(css).toContain("[data-paper-text='large']");
		expect(css).not.toContain('[data-text');
		expect(readFileSync('src/lib/utils/echartsTheme.ts', 'utf8')).toContain("'data-theme-managed'");
	});
});

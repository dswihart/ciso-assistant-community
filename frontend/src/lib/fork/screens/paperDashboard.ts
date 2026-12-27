import { isDarkTheme } from '#lib/utils/echartsTheme.js';
import { textWidth } from './chartRoom.js';

/**
 * A dashboard on paper. Its look there is in paperDashboard.css.
 *
 * On the screen all widgets stand in one grid with fixed row heights. A browser that breaks such a
 * grid over two pages cuts through its charts, or moves a drawing to the next page and leaves its
 * card behind. And a chart keeps the width it had in the window, so on paper it runs over the card
 * beside it. Therefore:
 * - the widgets are given in bands: rows that no widget crosses. On paper each band is a grid of its
 *   own that is not broken. On the screen a band has no box, and the one grid is as before.
 * - while the browser prints, each chart is there drawn anew in two sizes, for upright paper and for
 *   paper held sideways. The style sheet shows the one that fits.
 */

const COLUMNS = 12;
const GAP = 16;

/** The room inside the grid in CSS px, in the middle between Letter and A4, without and with 20 mm margin. */
export const PAPER_WIDTHS = { upright: 656, sideways: 950 };
/** What stands beside the grid on the page. It grows with the text. */
const BESIDE = 64;
/** The lowest page we count on, and what the title takes of the first one. The CSS has them too. */
const PAGES = { upright: 900, sideways: 640 };
const TITLE = 112;

/** A row is lower than the 150 px of the screen, so that more rows fit on a page. The CSS has it too. */
const ROW = 120;
/** So many rows still fit on a page held sideways, and below the title on the first one. */
const ROWS = 5;
const FIRST_ROWS = 4;

/** What a row of names needs below a chart, and what stands between them and the bars: the dates. */
const NAMES = 20;
const DATES = 56;
/** The bars of a chart with names are at least so high, and so are the lines of the others. */
const PLOT = 80;
const PLOT_ALONE = 70;

/** The chart gets the height of its card less title and padding, also when large text left it less. */
export const drawingHeight = (rows: number): number =>
	Math.max(100, rows * ROW + (rows - 1) * GAP - 96);

export interface Band<W> {
	/** How many rows it has on paper. */
	rows: number;
	widgets: W[];
	/** For each widget its first row in the band, from 0, and how many rows it has on paper. */
	places: { row: number; rows: number }[];
}

const top = (widget: any): number => widget.position_y || 0;
const left = (widget: any): number => widget.position_x || 0;
const high = (widget: any): number => widget.height || 2;
const right = (widget: any): number => left(widget) + (widget.width || 6);

/**
 * Groups the widgets into rows that no widget crosses, from top to bottom. A band that is higher than
 * a page is given in several bands: each card keeps its columns and stands below the ones it stood below.
 */
export function paperBands<W>(widgets: W[]): Band<W>[] {
	const crossed: { start: number; end: number; widgets: W[] }[] = [];
	for (const widget of widgets.toSorted((a, b) => top(a) - top(b))) {
		let band = crossed.at(-1);
		if (!band || top(widget) >= band.end) {
			band = { start: top(widget), end: 0, widgets: [] };
			crossed.push(band);
		}
		band.widgets.push(widget);
		band.end = Math.max(band.end, top(widget) + high(widget));
	}
	return crossed.flatMap(({ start, end, widgets }, index) =>
		end - start > ROWS
			? lowerBands(widgets, index === 0)
			: {
					rows: end - start,
					widgets,
					places: widgets.map((widget) => ({ row: top(widget) - start, rows: high(widget) }))
				}
	);
}

function lowerBands<W>(widgets: W[], first: boolean): Band<W>[] {
	const bands: Band<W>[] = [];
	for (const widget of widgets) {
		let band = bands.at(-1);
		const most = first && bands.length <= 1 ? FIRST_ROWS : ROWS;
		let rows = Math.min(high(widget), most);
		let row = 0;
		band?.widgets.forEach((other, i) => {
			if (left(other) < right(widget) && left(widget) < right(other))
				row = Math.max(row, band!.places[i].row + band!.places[i].rows);
		});
		if (!band || row + rows > most) {
			rows = Math.min(high(widget), first && !band ? FIRST_ROWS : ROWS);
			row = 0;
			band = { rows: 0, widgets: [], places: [] };
			bands.push(band);
		}
		band.widgets.push(widget);
		band.places.push({ row, rows });
		band.rows = Math.max(band.rows, row + rows);
	}
	return bands;
}

/**
 * How wide the inside of a card is on paper, when the card spans so many of the twelve columns. The
 * gaps and the padding grow with the text: `text` is 2 when it is twice as large as usual.
 */
export function cardWidth(span: number, paperWidth: number, text = 1): number {
	const gap = GAP * text;
	const column = (paperWidth - (COLUMNS - 1) * gap) / COLUMNS;
	return Math.max(80, span * column + (span - 1) * gap - 2 * gap);
}

/**
 * What changes in a chart on paper. The name of a target line stands inside, as on a phone, or its end
 * is cut off. The legend cannot be scrolled, so it shows all names: beside a wide chart, below a narrow
 * one. A small gauge has no room for all of its numbers.
 */
export function paperOption(option: any, width: number, height: number): any {
	return withLegend(withGauge(withTarget(option), width, height), width, height);
}

/** The height of the drawing: as wanted, or more where the names and the dates left no room for the bars. */
export function paperHeight(option: any, width: number, wanted: number): number {
	const grid = [option.grid].flat()[0];
	const { beside, below = 0 } = namesOf(option, width, wanted);
	if (grid && (beside || below))
		return Math.max(wanted, (Number(grid.top) || 0) + PLOT + DATES + below);
	if (below) return Math.max(wanted, PLOT + 10 + below);
	return Math.max(wanted, 100, hasAxis(option) ? aroundPlot(option) + PLOT_ALONE : 0);
}

function aroundPlot(option: any): number {
	const grid = [option.grid].flat()[0];
	return (Number(grid?.top) || 0) + (Number(grid?.bottom) || 0);
}

/** A sparkline has no axis and no room for one. */
const hasAxis = (option: any): boolean => aroundPlot(option) > DATES;

function withTarget(option: any): any {
	const series: any[] = [option.series ?? []].flat();
	if (!series.some((one) => one.markLine)) return option;
	return {
		...option,
		series: series.map((one) =>
			one.markLine
				? {
						...one,
						markLine: {
							...one.markLine,
							data: one.markLine.data?.map((line: any) =>
								line.label ? { ...line, label: { ...line.label, position: 'insideEndTop' } } : line
							),
							label: { ...one.markLine.label, position: 'insideEndTop' }
						}
					}
				: one
		)
	};
}

/**
 * The numbers stand closer to the ring of a small gauge. In a very small one only its value is left. The
 * whole stands a little higher, or the edge cuts off the target below it.
 */
function withGauge(option: any, width: number, height: number): any {
	const series: any[] = [option.series ?? []].flat();
	const radius = Math.min(width, height) * 0.45;
	if (radius >= 100 || !series.some((one) => one.type === 'gauge')) return option;
	const axisLabel = radius < 60 ? { show: false } : { distance: 18 };
	return {
		...option,
		series: series.map((one) =>
			one.type === 'gauge'
				? {
						...one,
						center: ['50%', '54%'],
						axisLabel: { ...one.axisLabel, ...axisLabel },
						// So that the needle ends before the numbers.
						pointer: { ...one.pointer, length: '40%' }
					}
				: one
		)
	};
}

/** How wide the names are beside the chart, or how high they are below it, in px. Without names: neither. */
function namesOf(option: any, width: number, height: number): { beside?: number; below?: number } {
	const legend = [option.legend].flat()[0];
	if (!legend || legend.show === false) return {};
	const names: unknown[] = [option.series]
		.flat()
		.flatMap((one) =>
			one.type === 'pie' ? (one.data ?? []).map((part: any) => part.name) : [one.name]
		);
	const beside = Math.max(...names.map((name) => textWidth(name))) + 50;
	if (
		width >= 420 &&
		legend.orient === 'vertical' &&
		names.length * 24 <= height &&
		beside <= width * 0.4
	)
		return { beside };
	// 34 px for the mark and the gap.
	let [lines, used] = [1, 0];
	for (const name of names) {
		const needs = textWidth(name) + 34;
		if (used && used + needs > width) [lines, used] = [lines + 1, 0];
		used += needs;
	}
	return { below: lines * NAMES + 8 };
}

function withLegend(option: any, width: number, height: number): any {
	const { beside, below } = namesOf(option, width, height);
	if (!beside && !below) return option;
	const legend = [option.legend].flat()[0];
	const grid = option.grid && [option.grid].flat();
	if (beside)
		return {
			...option,
			legend: [{ ...legend, type: 'plain' }],
			...(grid && { grid: grid.map((one: any) => ({ ...one, right: beside, bottom: DATES })) })
		};

	const room = below!;
	return {
		...option,
		legend: [
			{
				...legend,
				type: 'plain',
				orient: 'horizontal',
				left: 'center',
				right: null,
				top: 'auto',
				bottom: 0,
				itemWidth: 14,
				itemGap: 8,
				textStyle: { ...legend.textStyle, fontSize: 11 }
			}
		],
		...(grid && { grid: grid.map((one: any) => ({ ...one, right: 16, bottom: room + DATES })) }),
		series: [option.series].flat().map((one) => {
			if (one.type !== 'pie') return one;
			const outer = (Math.min(width, height - room) / 2) * 0.9;
			return {
				...one,
				center: [width / 2, (height - room) / 2],
				radius:
					parseFloat([one.radius].flat()[0]) && Array.isArray(one.radius)
						? [outer * 0.57, outer]
						: outer
			};
		})
	};
}

/** The chart in its last frame, drawn in that size, with a viewBox so that it can still be scaled. */
function drawing(echarts: any, option: any, width: number, height: number): SVGElement | null {
	const size = { width: Math.round(width), height: Math.round(height) };
	const copy = echarts.init(document.createElement('div'), isDarkTheme() ? 'dark' : null, {
		renderer: 'svg',
		...size
	});
	try {
		copy.setOption({
			...paperOption(option, size.width, size.height),
			animation: false
		});
		copy.getZr().flush();
		// A clone, because the drawing is emptied with the chart.
		const svg = copy.getDom().querySelector('svg')?.cloneNode(true) as SVGElement | undefined;
		if (!svg) return null;
		svg.removeAttribute('style');
		svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
		return svg;
	} finally {
		copy.dispose();
	}
}

function removeDrawings(grid: HTMLElement) {
	for (const old of grid.querySelectorAll('[data-paper-drawing]')) old.remove();
}

function addDrawings(echarts: any, grid: HTMLElement) {
	removeDrawings(grid);
	const root = document.documentElement;
	const text = (parseFloat(getComputedStyle(root).fontSize) || 16) / 16;
	// With large text a card has half of the paper or all of it: see the CSS.
	const large = root.dataset.paperText === 'large';
	const first = grid.querySelector('[data-paper-band]');
	for (const box of grid.querySelectorAll<HTMLElement>('[data-theme-managed]')) {
		const chart = echarts.getInstanceByDom(box);
		const card = box.closest<HTMLElement>('[data-paper-span]');
		if (!chart || !card) continue;
		const band = card.closest<HTMLElement>('[data-paper-rows]');
		const rows = Number(card.dataset.paperHeight) || 1;
		const columns = Number(card.dataset.paperSpan);
		const span = large ? (columns > 6 ? 12 : 6) : columns;
		// The chart is not higher than its part of the page (the same sum is in the CSS), less what
		// stands above it in its card.
		const share = large ? 1 : rows / (Number(band?.dataset.paperRows) || 1);
		const above = Math.max(0, card.clientHeight - box.clientHeight) + GAP;
		const title = (band && band === first ? TITLE : 0) + GAP;
		// One of several small charts in a card keeps its height.
		const alone = card.querySelectorAll('[data-theme-managed]').length === 1;
		// A small chart has only a part of its card.
		const style = getComputedStyle(card);
		const inside =
			card.clientWidth -
			(parseFloat(style.paddingLeft) || 0) -
			(parseFloat(style.paddingRight) || 0);
		const part = inside > 0 ? Math.min(1, box.clientWidth / inside) : 1;
		const drawings: HTMLElement[] = [];
		try {
			const option = chart.getOption();
			for (const name of ['upright', 'sideways'] as const) {
				const width = cardWidth(span, PAPER_WIDTHS[name] - BESIDE * (text - 1), text) * part;
				// Large text: the letters in the chart grow too, where it is wide enough for that.
				const zoom = large ? Math.max(1, Math.min(width / 200, text, 1.5)) : 1;
				const page = (PAGES[name] - title * text) * share - above;
				// On paper held sideways the letters grow most. There an axis needs as much more height, or its
				// numbers would run into each other.
				const wanted =
					name === 'sideways' && hasAxis(option)
						? Math.min(drawingHeight(rows), page / zoom)
						: Math.min(drawingHeight(rows), page) / zoom;
				const height = alone
					? zoom * paperHeight(option, width / zoom, wanted)
					: box.clientHeight || 40;
				const svg = drawing(echarts, option, width / zoom, height / zoom);
				if (!svg) throw new Error('no drawing');
				const holder = document.createElement('div');
				holder.dataset.paperDrawing = name;
				// Never higher than drawn: in a wide card it stands in the middle. Lower only where the
				// page is lower than we count on, and never so low that its letters cannot be read.
				svg.style.maxHeight = alone
					? `min(${height}px, max(${Math.round(0.7 * height)}px, calc((var(--paper-room) - 1rem) * ${share} - ${above}px)))`
					: `${height}px`;
				holder.append(svg);
				drawings.push(holder);
			}
		} catch {
			continue; // the chart of the screen is printed
		}
		box.after(...drawings);
	}
}

/** A print that has not told its end after so many ms is forgotten. */
const FORGOTTEN = 10 * 60 * 1000;

/** Below xl a print builds the charts of the screen anew, sometimes with the width they had on paper. */
function fitCharts(echarts: any, grid: HTMLElement) {
	for (const box of grid.querySelectorAll<HTMLElement>('[data-theme-managed]')) {
		const chart = echarts?.getInstanceByDom(box);
		if (chart && box.clientWidth && chart.getWidth() !== box.clientWidth)
			chart.resize({ width: 'auto', height: 'auto' });
	}
}

/** Svelte action for the grid: draws the charts for the paper before a print and removes them after it. */
export function paperCharts(grid: HTMLElement) {
	let echarts: any;
	let gone = false;
	// WebKit can tell the end of a print only after the start of the next one.
	let prints = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	import('echarts').then((module) => {
		if (!gone) echarts = module;
	});
	const end = () => {
		clearTimeout(timer);
		prints = 0;
		removeDrawings(grid);
	};
	const before = () => {
		if (!echarts) return;
		prints += 1;
		clearTimeout(timer);
		timer = setTimeout(end, FORGOTTEN);
		addDrawings(echarts, grid);
	};
	const after = () => {
		prints -= 1;
		if (prints > 0) return;
		end();
		// The second frame has the page of the screen again.
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				if (!gone && !prints) fitCharts(echarts, grid);
			})
		);
	};
	window.addEventListener('beforeprint', before);
	window.addEventListener('afterprint', after);
	return {
		destroy() {
			gone = true;
			end();
			window.removeEventListener('beforeprint', before);
			window.removeEventListener('afterprint', after);
		}
	};
}
